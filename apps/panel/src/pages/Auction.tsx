import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronRight,
  Gavel,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  formatMoney,
  type AppSettings,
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
  | { open: true; mode: 'create' | 'edit'; id?: string; title: string; description: string; amount: string };

const EMPTY_SHEET: LotSheetState = { open: false };

export default function AuctionPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [auction, setAuction] = useState<AuctionState | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'free' | 'assigned'>('all');
  const [search, setSearch] = useState('');
  const [nameDraft, setNameDraft] = useState('');
  const [sheet, setSheet] = useState<LotSheetState>(EMPTY_SHEET);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);

  const load = async () => {
    try {
      const [state, feed, appSettings] = await Promise.all([
        api.auction(),
        api.historyDonations(new URLSearchParams({ limit: '200', sort: 'date_desc' })),
        api.settings(),
      ]);
      setAuction(state);
      setDonations(feed.items);
      setSettings(appSettings);
      setNameDraft((current) => current || state.name);
      setError('');
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 4000);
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

  const lots = (auction?.lots ?? []).filter((lot) =>
    search.trim() ? lot.title.toLowerCase().includes(search.trim().toLowerCase()) : true,
  );
  const topChance = Math.max(0, ...(auction?.lots ?? []).map((lot) => lot.chance));
  const participants = new Set(
    (auction?.lots ?? []).flatMap((lot) => lot.contributors.map((item) => item.name)),
  ).size;
  const hideAmounts = settings?.auction.hideAmounts ?? false;
  const showChances = settings?.auction.showChances ?? true;
  const showContributors = settings?.auction.showContributors ?? true;
  const showTotal = settings?.auction.showTotal ?? true;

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

  const saveName = async () => {
    if (!auction || !nameDraft.trim() || nameDraft.trim() === auction.name) return;
    try {
      const state = await api.setAuctionName(nameDraft.trim());
      setAuction(state);
      toast('Название аукциона сохранено');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const openCreate = () => {
    setSheet({
      open: true,
      mode: 'create',
      title: '',
      description: '',
      amount: String(settings?.auction.defaultLotAmount ?? 0),
    });
  };

  const openEdit = (lot: AuctionLotView) => {
    setSheet({
      open: true,
      mode: 'edit',
      id: lot.id,
      title: lot.title,
      description: lot.description,
      amount: String(lot.amount ?? 0),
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
      const amount = Number(sheet.amount) || 0;
      const state =
        sheet.mode === 'create'
          ? await api.createAuctionLot(title, sheet.description.trim(), amount)
          : await api.updateAuctionLot(sheet.id!, {
              title,
              description: sheet.description.trim(),
              amount,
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

  const patchLot = async (
    lot: AuctionLotView,
    patch: Parameters<typeof api.updateAuctionLot>[1],
  ) => {
    try {
      const state = await api.updateAuctionLot(lot.id, patch);
      setAuction(state);
    } catch (reason) {
      toast((reason as Error).message, 'error');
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

  const finishAuction = async () => {
    if (!auction || auction.lots.length === 0) return;
    if (!window.confirm('Завершить аукцион и записать победителя по лидеру в историю?')) return;
    setBusy('finish');
    try {
      const state = await api.finishAuction('direct');
      setAuction(state);
      toast('Аукцион завершён и сохранён в истории');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const startNewAuction = async () => {
    if (!window.confirm('Начать новый аукцион? Текущие лоты будут очищены, завершённые останутся в истории.')) {
      return;
    }
    setBusy('new');
    try {
      const state = await api.newAuction('Аукцион');
      setAuction(state);
      setNameDraft(state.name);
      toast('Новый аукцион создан');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHead
        title="Аукцион"
        subtitle="Собирайте донаты в лоты, следите за шансами и запускайте колесо удачи."
        actions={
          <>
            <Button icon={<Trophy size={18} />} onClick={() => navigate('/wheel')}>
              Колесо удачи
            </Button>
            <Button icon={<Plus size={18} />} onClick={openCreate}>
              Новый лот
            </Button>
          </>
        }
      />

      <Card
        className={`auction-hero ${settings?.auction.backgroundImage ? 'has-bg' : ''}`}
        style={
          settings?.auction.backgroundImage
            ? {
                backgroundImage: `linear-gradient(rgba(10,8,14,${settings.auction.backgroundOpacity}), rgba(10,8,14,${settings.auction.backgroundOpacity})), url("${settings.auction.backgroundImage}")`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backdropFilter: `blur(${settings.auction.backgroundBlur}px)`,
              }
            : undefined
        }
      >
        <div className="auction-hero-main">
          <span className="auction-kicker">Аукцион</span>
          <input
            className="auction-name"
            value={nameDraft}
            onChange={(event) => setNameDraft(event.target.value)}
            onBlur={() => void saveName()}
            aria-label="Название аукциона"
          />
          <p className="muted">
            {auction?.lots.length ?? 0} лотов · {auction?.contributions.length ?? 0} донатов ·{' '}
            {participants} участников
          </p>
        </div>
        <div className="auction-hero-stats">
          {showTotal ? (
            <div>
              <span>Всего</span>
              <strong>{hideAmounts ? '•••' : formatMoney(auction?.total ?? 0, 'RUB')}</strong>
            </div>
          ) : null}
          <div>
            <span>Лидер</span>
            <strong>{topChance ? `${Math.round(topChance)}%` : '—'}</strong>
          </div>
          <div>
            <span>Статус</span>
            <StatusChip tone={auction?.active ? 'ok' : 'muted'}>
              {auction?.active ? 'приём открыт' : 'пауза'}
            </StatusChip>
          </div>
        </div>
        <div className="auction-hero-actions">
          <Switch checked={Boolean(auction?.active)} onChange={() => void toggleActive()} label="Приём донатов" />
          <Button
            size="sm"
            variant="ghost"
            icon={<RotateCcw size={14} />}
            loading={busy === 'new'}
            onClick={() => void startNewAuction()}
          >
            Новый аукцион
          </Button>
          <Button
            size="sm"
            icon={<Trophy size={14} />}
            loading={busy === 'finish'}
            disabled={(auction?.lots.length ?? 0) === 0}
            onClick={() => void finishAuction()}
          >
            Завершить
          </Button>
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
                    <span>{hideAmounts ? '•••' : formatMoney(donation.amount, donation.currency)}</span>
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

        <Card className="auction-lots-panel">
          <div className="auction-toolbar">
            <div className="auction-search">
              <Search size={16} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Поиск лота"
                aria-label="Поиск лота"
              />
            </div>
            <Button size="sm" variant="ghost" icon={<Plus size={14} />} onClick={openCreate}>
              Лот
            </Button>
          </div>

          {auction && auction.lots.length === 0 ? (
            <EmptyState
              icon={<Gavel size={26} />}
              title="Лотов пока нет"
              text="Создайте первый лот, затем перетащите в него донаты."
              action={
                <Button icon={<Plus size={16} />} onClick={openCreate}>
                  Создать лот
                </Button>
              }
            />
          ) : null}

          <div className="lot-list">
            {lots.map((lot, index) => (
              <div
                key={lot.id}
                className={`lot-row ${dragOver === lot.id ? 'drop-target' : ''} ${
                  lot.status === 'closed' ? 'lot-closed' : ''
                } ${lot.favorite ? 'favorite' : ''}`}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragOver(lot.id);
                }}
                onDragLeave={() => setDragOver((current) => (current === lot.id ? null : current))}
                onDrop={(event) => drop(lot, event)}
              >
                <span className="lot-index">{index + 1}</span>
                <button
                  type="button"
                  className={`lot-star ${lot.favorite ? 'on' : ''}`}
                  aria-label={lot.favorite ? 'Убрать из избранного' : 'В избранное'}
                  onClick={() => void patchLot(lot, { favorite: !lot.favorite })}
                >
                  <Star size={16} />
                </button>

                <div className="lot-main">
                  <input
                    className="lot-title-input"
                    defaultValue={lot.title}
                    onBlur={(event) => {
                      const title = event.target.value.trim();
                      if (!title) {
                        event.target.value = lot.title;
                        return;
                      }
                      if (title !== lot.title) void patchLot(lot, { title });
                    }}
                    aria-label="Название лота"
                  />
                  <span className="lot-sub">
                    {lot.count} донатов
                    {showContributors && lot.contributors.length > 0
                      ? ` · ${lot.contributors.slice(0, 3).map((item) => item.name).join(', ')}`
                      : ''}
                  </span>
                </div>

                <div className="lot-money">
                  <input
                    type="number"
                    min="0"
                    defaultValue={lot.amount ?? 0}
                    onBlur={(event) => {
                      const amount = Number(event.target.value) || 0;
                      if (amount !== (lot.amount ?? 0)) void patchLot(lot, { amount });
                    }}
                    aria-label="Ручная сумма лота"
                  />
                  <strong>{hideAmounts ? '•••' : formatMoney(lot.total, 'RUB')}</strong>
                </div>

                {showChances ? (
                  <div className="lot-chance">
                    <strong>{lot.chance.toFixed(1)}%</strong>
                    <span>шанс</span>
                  </div>
                ) : (
                  <div className="lot-chance" />
                )}

                <div className="lot-row-actions">
                  <button type="button" aria-label="Изменить лот" onClick={() => openEdit(lot)}>
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    aria-label="Удалить лот"
                    onClick={() => void deleteLot(lot)}
                  >
                    <Trash2 size={15} />
                  </button>
                  <ChevronRight size={16} className="lot-arrow" />
                </div>
              </div>
            ))}
          </div>
        </Card>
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
            <Field label="Ручная сумма" htmlFor="lot-amount" help="Добавляется к сумме донатов в лоте.">
              <TextInput
                id="lot-amount"
                type="number"
                min="0"
                value={sheet.amount}
                onChange={(event) => setSheet({ ...sheet, amount: event.target.value })}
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
