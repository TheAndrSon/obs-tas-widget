import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Gavel,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatMoney,
  type AuctionLotView,
  type AuctionState,
  type Donation,
} from '@obs-widgets/core';
import { api } from '../api';
import { Sheet } from '../components/Sheet';
import {
  Button,
  Card,
  EmptyState,
  Field,
  PageHead,
  Select,
  StatusChip,
  Switch,
  TextArea,
  TextInput,
  useToast,
} from '../components/ui';

type LotSheetState =
  | { open: false }
  | { open: true; mode: 'create' | 'edit'; id?: string; title: string; description: string };

const EMPTY_SHEET: LotSheetState = { open: false };

export default function AuctionPage() {
  const toast = useToast();
  const [auction, setAuction] = useState<AuctionState | null>(null);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'free' | 'assigned'>('all');
  const [sheet, setSheet] = useState<LotSheetState>(EMPTY_SHEET);
  const [saving, setSaving] = useState(false);
  const [dragOver, setDragOver] = useState<string | null>(null);

  const load = async () => {
    try {
      const [state, feed] = await Promise.all([
        api.auction(),
        api.historyDonations(new URLSearchParams({ limit: '100', sort: 'date_desc' })),
      ]);
      setAuction(state);
      setDonations(feed.items);
      setError('');
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(timer);
  }, []);

  const assignedByDonation = useMemo(() => {
    const map = new Map<string, string>();
    for (const contribution of auction?.contributions ?? []) {
      map.set(contribution.donationId, contribution.lotId);
    }
    return map;
  }, [auction]);

  const lotsById = useMemo(() => {
    const map = new Map<string, AuctionLotView>();
    for (const lot of auction?.lots ?? []) map.set(lot.id, lot);
    return map;
  }, [auction]);

  const visibleDonations = donations.filter((donation) => {
    const assigned = assignedByDonation.has(donation.id);
    if (filter === 'free') return !assigned;
    if (filter === 'assigned') return assigned;
    return true;
  });

  const toggleActive = async () => {
    if (!auction) return;
    try {
      const state = await api.setAuctionActive(!auction.active);
      setAuction(state);
      toast(state.active ? 'Приём донатов открыт' : 'Приём донатов закрыт');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const openCreate = () => {
    setSheet({ open: true, mode: 'create', title: '', description: '' });
  };

  const openEdit = (lot: AuctionLotView) => {
    setSheet({
      open: true,
      mode: 'edit',
      id: lot.id,
      title: lot.title,
      description: lot.description,
    });
  };

  const saveLot = async () => {
    if (!sheet.open) return;
    const title = sheet.title.trim();
    if (!title) {
      toast('Укажите название лота', 'error');
      return;
    }
    setSaving(true);
    try {
      const state =
        sheet.mode === 'create'
          ? await api.createAuctionLot(title, sheet.description.trim())
          : await api.updateAuctionLot(sheet.id!, {
              title,
              description: sheet.description.trim(),
            });
      setAuction(state);
      setSheet(EMPTY_SHEET);
      toast(sheet.mode === 'create' ? 'Лот создан' : 'Лот сохранён');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const deleteLot = async (lot: AuctionLotView) => {
    if (!window.confirm(`Удалить лот «${lot.title}»? Донаты останутся в истории.`)) return;
    try {
      const state = await api.deleteAuctionLot(lot.id);
      setAuction(state);
      toast('Лот удалён');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const toggleLotStatus = async (lot: AuctionLotView) => {
    try {
      const state = await api.updateAuctionLot(lot.id, {
        status: lot.status === 'active' ? 'closed' : 'active',
      });
      setAuction(state);
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const assign = async (lotId: string, donationId: string) => {
    try {
      const state = await api.assignAuctionDonation(lotId, donationId);
      setAuction(state);
      toast('Донат добавлен в лот');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const unassign = async (lotId: string, donationId: string) => {
    try {
      const state = await api.removeAuctionContribution(lotId, donationId);
      setAuction(state);
      toast('Донат убран из лота');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const drop = (lot: AuctionLotView, event: React.DragEvent) => {
    event.preventDefault();
    setDragOver(null);
    if (lot.status === 'closed') {
      toast('Лот закрыт', 'error');
      return;
    }
    const donationId = event.dataTransfer.getData('text/donation');
    if (donationId) void assign(lot.id, donationId);
  };

  return (
    <>
      <PageHead
        title="Аукцион"
        subtitle="Донаты собираются в лоты. Перетащите карточку доната в лот или выберите лот в карточке."
        actions={
          <Button variant="primary" icon={<Plus size={18} />} onClick={openCreate}>
            Новый лот
          </Button>
        }
      />

      <Card className="auction-toggle">
        <div className="auction-toggle-text">
          <span className="auction-icon">
            <Gavel size={20} />
          </span>
          <div>
            <strong>Приём донатов {auction?.active ? 'открыт' : 'закрыт'}</strong>
            <p className="muted">
              Донаты продолжают идти во все активные виджеты. Здесь они распределяются по лотам.
            </p>
          </div>
        </div>
        <div className="auction-toggle-actions">
          <StatusChip tone={auction?.active ? 'ok' : 'muted'}>
            {auction?.active ? 'активен' : 'пауза'}
          </StatusChip>
          <Switch
            checked={Boolean(auction?.active)}
            onChange={() => void toggleActive()}
            label="Приём донатов"
          />
        </div>
      </Card>

      {error ? <Card className="danger-card">{error}</Card> : null}

      <div className="auction-layout">
        <Card className="auction-feed">
          <div className="card-head">
            <h2 className="card-title">Донаты</h2>
            <Select
              value={filter}
              aria-label="Фильтр донатов"
              onChange={(event) => setFilter(event.target.value as typeof filter)}
            >
              <option value="all">Все</option>
              <option value="free">Свободные</option>
              <option value="assigned">В лотах</option>
            </Select>
          </div>

          {visibleDonations.length === 0 ? (
            <EmptyState
              icon={<Gavel size={24} />}
              title="Донатов нет"
              text="Отправьте тестовый донат в интеграциях или измените фильтр."
            />
          ) : null}

          <div className="auction-feed-list">
            {visibleDonations.map((donation) => {
              const lotId = assignedByDonation.get(donation.id);
              const lot = lotId ? lotsById.get(lotId) : undefined;
              return (
                <article
                  key={donation.id}
                  className={`donation-card ${lot ? 'assigned' : ''}`}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData('text/donation', donation.id);
                    event.dataTransfer.effectAllowed = 'move';
                  }}
                >
                  <div className="donation-card-top">
                    <strong>{donation.donorName}</strong>
                    <span>{formatMoney(donation.amount, donation.currency)}</span>
                  </div>
                  <p className="donation-message">{donation.message || 'Без сообщения'}</p>
                  <div className="donation-meta">
                    <span>{donation.provider}</span>
                    <span>{donation.widgetName}</span>
                    <span>
                      {new Date(donation.occurredAt).toLocaleString('ru-RU', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <div className="donation-actions">
                    {lot ? (
                      <span className="assigned-chip">
                        <CheckCircle2 size={14} />
                        {lot.title}
                        <button
                          type="button"
                          aria-label="Убрать из лота"
                          onClick={() => void unassign(lot.id, donation.id)}
                        >
                          <X size={13} />
                        </button>
                      </span>
                    ) : null}
                    <Select
                      value={lot?.id ?? ''}
                      aria-label="Добавить в лот"
                      onChange={(event) => {
                        const nextLotId = event.target.value;
                        if (!nextLotId) return;
                        void assign(nextLotId, donation.id);
                      }}
                    >
                      <option value="">В лот…</option>
                      {(auction?.lots ?? []).map((item) => (
                        <option key={item.id} value={item.id} disabled={item.status === 'closed'}>
                          {item.title}
                        </option>
                      ))}
                    </Select>
                  </div>
                </article>
              );
            })}
          </div>
        </Card>

        <div className="auction-lots">
          {auction && auction.lots.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Gavel size={26} />}
                title="Лотов пока нет"
                text="Создайте первый лот, затем перетащите в него донаты."
                action={
                  <Button variant="primary" icon={<Plus size={16} />} onClick={openCreate}>
                    Создать лот
                  </Button>
                }
              />
            </Card>
          ) : null}

          {auction?.lots.map((lot) => (
            <Card
              key={lot.id}
              className={`lot-card ${dragOver === lot.id ? 'drop-target' : ''} ${
                lot.status === 'closed' ? 'lot-closed' : ''
              }`}
              onDragOver={(event) => {
                event.preventDefault();
                setDragOver(lot.id);
              }}
              onDragLeave={() => setDragOver((current) => (current === lot.id ? null : current))}
              onDrop={(event) => drop(lot, event)}
            >
              <div className="lot-head">
                <div>
                  <h2>{lot.title}</h2>
                  <p>{lot.description || 'Без описания'}</p>
                </div>
                <StatusChip tone={lot.status === 'active' ? 'ok' : 'muted'}>
                  {lot.status === 'active' ? 'открыт' : 'закрыт'}
                </StatusChip>
              </div>

              <div className="lot-total">
                <strong>{formatMoney(lot.total, 'RUB')}</strong>
                <span>{lot.count} донатов</span>
              </div>

              <div className="lot-actions">
                <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => openEdit(lot)}>
                  Изменить
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void toggleLotStatus(lot)}>
                  {lot.status === 'active' ? 'Закрыть' : 'Открыть'}
                </Button>
                <Button size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={() => void deleteLot(lot)}>
                  Удалить
                </Button>
              </div>
              <p className="lot-hint">Перетащите сюда карточку доната</p>
            </Card>
          ))}
        </div>
      </div>

      <Sheet
        open={sheet.open}
        onClose={() => setSheet(EMPTY_SHEET)}
        title={sheet.open && sheet.mode === 'edit' ? 'Редактировать лот' : 'Новый лот'}
      >
        {sheet.open ? (
          <form
            className="test-form"
            onSubmit={(event) => {
              event.preventDefault();
              void saveLot();
            }}
          >
            <Field label="Название" htmlFor="lot-title">
              <TextInput
                id="lot-title"
                value={sheet.title}
                onChange={(event) => setSheet({ ...sheet, title: event.target.value })}
                placeholder="Например: Скип очереди"
              />
            </Field>
            <Field label="Описание" htmlFor="lot-description">
              <TextArea
                id="lot-description"
                rows={3}
                value={sheet.description}
                onChange={(event) => setSheet({ ...sheet, description: event.target.value })}
                placeholder="Что разыгрывается"
              />
            </Field>
            <div className="sheet-actions">
              <Button type="button" variant="ghost" onClick={() => setSheet(EMPTY_SHEET)}>
                Отмена
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                Сохранить
              </Button>
            </div>
          </form>
        ) : null}
      </Sheet>
    </>
  );
}
