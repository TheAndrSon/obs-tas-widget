import { useEffect, useState } from 'react';
import { BarChart3, Gavel, History as HistoryIcon, Search, ShieldAlert } from 'lucide-react';
import {
  formatMoney,
  formatSeconds,
  type DonationStats,
  type Donation,
} from '@obs-widgets/core';
import { api, type DonationsResponse, type SystemEvent, type WidgetSummary } from '../api';
import { AuctionHistory } from '../components/AuctionHistory';
import {
  Button,
  Card,
  EmptyState,
  PageHead,
  Select,
  StatusChip,
  TextInput,
} from '../components/ui';

const WEEKDAYS = [
  { value: '1', label: 'Понедельник' },
  { value: '2', label: 'Вторник' },
  { value: '3', label: 'Среда' },
  { value: '4', label: 'Четверг' },
  { value: '5', label: 'Пятница' },
  { value: '6', label: 'Суббота' },
  { value: '0', label: 'Воскресенье' },
];

const MONTHS = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];

const PROVIDERS = [
  { value: 'donationalerts', label: 'DonationAlerts' },
  { value: 'donatepay', label: 'DonatePay' },
  { value: 'donatex', label: 'DonateX' },
  { value: 'donli', label: 'Donli' },
  { value: 'webhook', label: 'Вебхук' },
  { value: 'test', label: 'Тест' },
  { value: 'custom', label: 'Другая' },
];

const LIMIT = 30;

export default function HistoryPage() {
  const [tab, setTab] = useState<'donations' | 'auctions' | 'system'>('donations');
  const [widgets, setWidgets] = useState<WidgetSummary[]>([]);
  const [data, setData] = useState<DonationsResponse | null>(null);
  const [system, setSystem] = useState<SystemEvent[] | null>(null);
  const [stats, setStats] = useState<DonationStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [period, setPeriod] = useState('');
  const [provider, setProvider] = useState('');
  const [widgetId, setWidgetId] = useState('');
  const [weekday, setWeekday] = useState('');
  const [month, setMonth] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [sort, setSort] = useState('date_desc');
  const [offset, setOffset] = useState(0);

  const [statsPeriod, setStatsPeriod] = useState<'week' | 'month' | 'year'>('week');

  useEffect(() => {
    api.widgets().then(setWidgets).catch(() => undefined);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setOffset(0);
  }, [debouncedQuery, period, provider, widgetId, weekday, month, min, max, sort]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams();
    if (debouncedQuery) params.set('q', debouncedQuery);
    if (period) params.set('period', period);
    if (provider) params.set('provider', provider);
    if (widgetId) params.set('widgetId', widgetId);
    if (weekday) params.set('weekday', weekday);
    if (month) params.set('month', month);
    if (min !== '') params.set('min', min);
    if (max !== '') params.set('max', max);
    params.set('sort', sort);
    params.set('limit', String(LIMIT));
    params.set('offset', String(offset));

    api
      .historyDonations(params)
      .then((response) => {
        if (!cancelled) {
          setData(response);
          setError('');
        }
      })
      .catch((reason: Error) => {
        if (!cancelled) setError(reason.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, period, provider, widgetId, weekday, month, min, max, sort, offset]);

  useEffect(() => {
    const params = new URLSearchParams();
    params.set('period', statsPeriod);
    if (provider) params.set('provider', provider);
    if (widgetId) params.set('widgetId', widgetId);
    api.historyStats(params).then(setStats).catch(() => undefined);
  }, [statsPeriod, provider, widgetId]);

  useEffect(() => {
    api.historySystem(200).then(setSystem).catch(() => undefined);
  }, [tab]);

  const total = data?.total ?? 0;
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + LIMIT, total);
  const maxValue = Math.max(1, ...(stats?.buckets.map((bucket) => bucket.value) ?? [0]));

  const resetFilters = () => {
    setQuery('');
    setPeriod('');
    setProvider('');
    setWidgetId('');
    setWeekday('');
    setMonth('');
    setMin('');
    setMax('');
    setSort('date_desc');
    setOffset(0);
  };

  return (
    <>
      <PageHead
        title="История"
        subtitle="Все донаты и системные изменения. История не удаляется вместе с виджетами."
        actions={<StatusChip tone="muted">{total} событий</StatusChip>}
      />

      <div className="tabs">
        <button
          type="button"
          className={`tab ${tab === 'donations' ? 'active' : ''}`}
          onClick={() => setTab('donations')}
        >
          <HistoryIcon size={16} /> Донаты
        </button>
        <button
          type="button"
          className={`tab ${tab === 'auctions' ? 'active' : ''}`}
          onClick={() => setTab('auctions')}
        >
          <Gavel size={16} /> Аукционы
        </button>
        <button
          type="button"
          className={`tab ${tab === 'system' ? 'active' : ''}`}
          onClick={() => setTab('system')}
        >
          <ShieldAlert size={16} /> Система
        </button>
      </div>

      {tab === 'donations' ? (
        <>
          <Card>
            <div className="chart-head">
              <div>
                <h2 className="card-title">График поступлений</h2>
                <p className="muted">
                  {stats ? `${formatMoney(stats.total, 'RUB')} · ${stats.count} донатов` : 'Загрузка…'}
                </p>
              </div>
              <div className="segmented">
                {(['week', 'month', 'year'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={statsPeriod === value ? 'on' : ''}
                    onClick={() => setStatsPeriod(value)}
                  >
                    {value === 'week' ? 'Неделя' : value === 'month' ? 'Месяц' : 'Год'}
                  </button>
                ))}
              </div>
            </div>

            <div className="chart" role="img" aria-label="График поступлений">
              {(stats?.buckets ?? []).map((bucket, index) => (
                <div className="chart-col" key={`${bucket.label}-${index}`}>
                  <div className="chart-track">
                    <div
                      className="chart-bar"
                      style={{ height: `${(bucket.value / maxValue) * 100}%` }}
                      title={`${bucket.label}: ${formatMoney(bucket.value, 'RUB')}`}
                    />
                  </div>
                  <span className="chart-label">{bucket.label}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <div className="filter-row">
              <div className="search">
                <Search size={16} />
                <TextInput
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Поиск по нику или виджету"
                  aria-label="Поиск"
                />
              </div>

              <Select value={period} aria-label="Период" onChange={(event) => setPeriod(event.target.value)}>
                <option value="">Всё время</option>
                <option value="today">Сегодня</option>
                <option value="yesterday">Вчера</option>
                <option value="7d">7 дней</option>
                <option value="30d">30 дней</option>
                <option value="month">Этот месяц</option>
              </Select>

              <Select value={provider} aria-label="Площадка" onChange={(event) => setProvider(event.target.value)}>
                <option value="">Все площадки</option>
                {PROVIDERS.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </Select>

              <Select value={widgetId} aria-label="Виджет" onChange={(event) => setWidgetId(event.target.value)}>
                <option value="">Все виджеты</option>
                {widgets.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </Select>

              <Select value={weekday} aria-label="День недели" onChange={(event) => setWeekday(event.target.value)}>
                <option value="">Любой день</option>
                {WEEKDAYS.map((day) => (
                  <option key={day.value} value={day.value}>{day.label}</option>
                ))}
              </Select>

              <Select value={month} aria-label="Месяц" onChange={(event) => setMonth(event.target.value)}>
                <option value="">Любой месяц</option>
                {MONTHS.map((label, index) => (
                  <option key={label} value={String(index + 1)}>{label}</option>
                ))}
              </Select>

              <TextInput
                className="filter-num"
                type="number"
                min={0}
                placeholder="Сумма от"
                value={min}
                onChange={(event) => setMin(event.target.value)}
              />
              <TextInput
                className="filter-num"
                type="number"
                min={0}
                placeholder="Сумма до"
                value={max}
                onChange={(event) => setMax(event.target.value)}
              />

              <Select value={sort} aria-label="Сортировка" onChange={(event) => setSort(event.target.value)}>
                <option value="date_desc">Сначала новые</option>
                <option value="date_asc">Сначала старые</option>
                <option value="amount_desc">Сумма ↓</option>
                <option value="amount_asc">Сумма ↑</option>
                <option value="name_asc">По нику</option>
              </Select>

              <Button size="sm" variant="ghost" onClick={resetFilters}>Сбросить</Button>
            </div>

            {error ? <p className="error-text">{error}</p> : null}

            {!loading && data && data.items.length === 0 ? (
              <EmptyState
                icon={<BarChart3 size={26} />}
                title="Донатов не найдено"
                text="Измените фильтры или отправьте тестовый донат в интеграциях."
              />
            ) : null}

            {data && data.items.length > 0 ? (
              <>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Время</th>
                        <th>Виджет</th>
                        <th>Донор</th>
                        <th>Сумма</th>
                        <th>Время+</th>
                        <th>Площадка</th>
                        <th>Сообщение</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((donation) => (
                        <tr key={donation.id}>
                          <td className="nowrap">
                            {new Date(donation.occurredAt).toLocaleString('ru-RU', {
                              day: '2-digit', month: '2-digit', year: '2-digit',
                              hour: '2-digit', minute: '2-digit',
                            })}
                          </td>
                          <td className="nowrap muted">{donation.widgetName}</td>
                          <td>
                            <button
                              type="button"
                              className="linklike"
                              onClick={() => setQuery(donation.donorName)}
                            >
                              {donation.donorName}
                            </button>
                          </td>
                          <td className="nowrap">{formatMoney(donation.amount, donation.currency)}</td>
                          <td className="nowrap accent">+{formatSeconds(donation.secondsAwarded)}</td>
                          <td className="nowrap muted">{donation.provider}</td>
                          <td className="message">{donation.message || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="pager">
                  <span>{from}–{to} из {total}</span>
                  <div className="pager-buttons">
                    <Button size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - LIMIT))}>
                      Назад
                    </Button>
                    <Button size="sm" disabled={offset + LIMIT >= total} onClick={() => setOffset(offset + LIMIT)}>
                      Вперёд
                    </Button>
                  </div>
                </div>
              </>
            ) : null}

            {loading ? <p className="muted">Загружаем историю…</p> : null}
          </Card>
        </>
      ) : null}

      {tab === 'auctions' ? <AuctionHistory /> : null}

      {tab === 'system' ? (
        <Card>
          <h2 className="card-title">Системный лог</h2>
          {!system ? <p className="muted">Загрузка…</p> : null}
          {system && system.length === 0 ? (
            <EmptyState icon={<ShieldAlert size={26} />} title="Событий пока нет" />
          ) : null}
          {system && system.length > 0 ? (
            <div className="system-log">
              {system.map((event) => (
                <div className="system-row" key={event.id}>
                  <span className="system-time">
                    {new Date(event.createdAt).toLocaleString('ru-RU', {
                      day: '2-digit', month: '2-digit',
                      hour: '2-digit', minute: '2-digit',
                    })}
                  </span>
                  <span className="system-widget">{event.widgetName}</span>
                  <span>{event.payload.message ?? event.payload.action ?? 'Изменение'}</span>
                </div>
              ))}
            </div>
          ) : null}
        </Card>
      ) : null}
    </>
  );
}
