import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { formatMoney, formatSeconds, type Donation } from '@obs-widgets/core';
import { api, type DonationsResponse } from '../api';
import { Button, EmptyState, Select, TextInput, useToast } from './ui';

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
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

const LIMIT = 25;

export function DonationHistory({ widgetId, currency }: { widgetId: string; currency: string }) {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [period, setPeriod] = useState('');
  const [weekday, setWeekday] = useState('');
  const [month, setMonth] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [sort, setSort] = useState('date_desc');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<DonationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [replaying, setReplaying] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setOffset(0);
  }, [debouncedQuery, period, weekday, month, min, max, sort]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams();
    if (debouncedQuery) params.set('q', debouncedQuery);
    if (period) params.set('period', period);
    if (weekday) params.set('weekday', weekday);
    if (month) params.set('month', month);
    if (min !== '') params.set('min', min);
    if (max !== '') params.set('max', max);
    params.set('sort', sort);
    params.set('limit', String(LIMIT));
    params.set('offset', String(offset));

    api
      .donations(widgetId, params)
      .then((response) => {
        if (cancelled) return;
        setData(response);
        setError('');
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
  }, [widgetId, debouncedQuery, period, weekday, month, min, max, sort, offset, reloadKey]);

  const replay = async (donation: Donation) => {
    setReplaying(donation.id);
    try {
      await api.replay(widgetId, donation.id);
      toast('Повтор показан на экране, время не начислено');
      setReloadKey((key) => key + 1);
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setReplaying(null);
    }
  };

  const resetFilters = () => {
    setQuery('');
    setPeriod('');
    setWeekday('');
    setMonth('');
    setSort('date_desc');
    setMin('');
    setMax('');
    setOffset(0);
  };

  const total = data?.total ?? 0;
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + LIMIT, total);

  return (
    <div className="history">
      <div className="filter-row">
        <div className="search">
          <Search size={16} />
          <TextInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Поиск по нику"
            aria-label="Поиск по нику"
          />
        </div>

        <TextInput
          className="filter-num"
          type="number"
          min={0}
          placeholder="Сумма от"
          aria-label="Сумма от"
          value={min}
          onChange={(event) => setMin(event.target.value)}
        />
        <TextInput
          className="filter-num"
          type="number"
          min={0}
          placeholder="Сумма до"
          aria-label="Сумма до"
          value={max}
          onChange={(event) => setMax(event.target.value)}
        />

        <Select value={period} aria-label="Период" onChange={(event) => setPeriod(event.target.value)}>
          <option value="">Всё время</option>
          <option value="today">Сегодня</option>
          <option value="yesterday">Вчера</option>
          <option value="7d">7 дней</option>
          <option value="30d">30 дней</option>
          <option value="month">Этот месяц</option>
        </Select>

        <Select value={weekday} aria-label="День недели" onChange={(event) => setWeekday(event.target.value)}>
          <option value="">Любой день</option>
          {WEEKDAYS.map((day) => (
            <option key={day.value} value={day.value}>
              {day.label}
            </option>
          ))}
        </Select>

        <Select value={month} aria-label="Месяц" onChange={(event) => setMonth(event.target.value)}>
          <option value="">Любой месяц</option>
          {MONTHS.map((label, index) => (
            <option key={label} value={String(index + 1)}>
              {label}
            </option>
          ))}
        </Select>

        <Select value={sort} aria-label="Сортировка" onChange={(event) => setSort(event.target.value)}>
          <option value="date_desc">Сначала новые</option>
          <option value="date_asc">Сначала старые</option>
          <option value="amount_desc">Сумма ↓</option>
          <option value="amount_asc">Сумма ↑</option>
          <option value="name_asc">По нику</option>
        </Select>

        <Button size="sm" variant="ghost" onClick={resetFilters}>
          Сбросить
        </Button>
      </div>

      {error ? <p className="error-text">{error}</p> : null}

      {!loading && data && data.items.length === 0 ? (
        <EmptyState
          icon={<Search size={26} />}
          title="Донатов не найдено"
          text="Измените фильтры или отправьте тестовый донат."
        />
      ) : null}

      {data && data.items.length > 0 ? (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Время</th>
                  <th>Донор</th>
                  <th>Сумма</th>
                  <th>Время+</th>
                  <th>Цена</th>
                  <th>Сообщение</th>
                  <th>Повтор</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.items.map((donation) => (
                  <tr key={donation.id}>
                    <td className="nowrap">
                      {new Date(donation.occurredAt).toLocaleString('ru-RU', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="linklike"
                        onClick={() => setQuery(donation.donorName)}
                        title="Показать донаты этого донора"
                      >
                        {donation.donorName}
                      </button>
                    </td>
                    <td className="nowrap">{formatMoney(donation.amount, donation.currency)}</td>
                    <td className="nowrap accent">+{formatSeconds(donation.secondsAwarded)}</td>
                    <td className="nowrap muted">
                      {formatMoney(donation.pricePerMinute, currency)}
                    </td>
                    <td className="message">{donation.message || '—'}</td>
                    <td className="nowrap muted">{donation.replayCount || '—'}</td>
                    <td>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={replaying === donation.id}
                        onClick={() => void replay(donation)}
                      >
                        Повторить
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pager">
            <span>
              {from}–{to} из {total}
            </span>
            <div className="pager-buttons">
              <Button
                size="sm"
                disabled={offset === 0}
                icon={<ChevronLeft size={16} />}
                onClick={() => setOffset(Math.max(0, offset - LIMIT))}
              >
                Назад
              </Button>
              <Button
                size="sm"
                disabled={offset + LIMIT >= total}
                onClick={() => setOffset(offset + LIMIT)}
              >
                Вперёд <ChevronRight size={16} />
              </Button>
            </div>
          </div>
        </>
      ) : null}

      {loading ? <p className="muted">Загружаем историю…</p> : null}
    </div>
  );
}
