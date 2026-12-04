import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FlaskConical,
  History as HistoryIcon,
  Link2,
  Minus,
  Palette,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { formatMoney, formatTimer } from '@obs-widgets/core';
import { api, type WidgetDetail } from '../api';
import { DonationHistory } from '../components/DonationHistory';
import { SettingsForm } from '../components/SettingsForm';
import { Sheet } from '../components/Sheet';
import {
  Button,
  Card,
  CopyField,
  Field,
  IconButton,
  PageHead,
  PageLoader,
  StatusChip,
  TextArea,
  TextInput,
  useToast,
} from '../components/ui';

type View = 'menu' | 'logic' | 'design' | 'donations';

const LOGIC_GROUPS = ['timer', 'price', 'goal', 'messages'];
const DESIGN_GROUPS = ['appearance'];

const VIEW_TITLE: Record<Exclude<View, 'menu'>, string> = {
  logic: 'Логика',
  design: 'Дизайн',
  donations: 'Донаты',
};

export default function WidgetPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [detail, setDetail] = useState<WidgetDetail | null>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>('menu');
  const [busy, setBusy] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const [nameDraft, setNameDraft] = useState('');
  const [timeHours, setTimeHours] = useState('0');
  const [timeMinutes, setTimeMinutes] = useState('0');
  const [timeSeconds, setTimeSeconds] = useState('0');
  const [testName, setTestName] = useState('Тестер');
  const [testAmount, setTestAmount] = useState('100');
  const [testMessage, setTestMessage] = useState('');

  useEffect(() => {
    setView('menu');
    api
      .widget(id)
      .then((widget) => {
        setDetail(widget);
        setTestAmount(String(widget.state?.price ?? 100));
      })
      .catch((reason: Error) => setError(reason.message));
  }, [id]);

  useEffect(() => {
    if (!detail) return;
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${protocol}://${location.host}/w/${detail.publicToken}/ws`);
    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data as string) as { type: string; payload: unknown };
        if (message.type === 'state' || message.type === 'hello') {
          const payload = message.payload as { state?: WidgetDetail['state'] };
          if (payload.state) {
            setDetail((current) => (current ? { ...current, state: payload.state! } : current));
          }
        }
      } catch {
        // игнорируем
      }
    };
    return () => socket.close();
  }, [detail?.publicToken]);

  const run = async (action: string, payload: Record<string, unknown> = {}) => {
    setBusy(action);
    try {
      const result = await api.action(id, action, payload);
      if (result.state) {
        setDetail((current) => (current ? { ...current, state: result.state! } : current));
      }
      if (action === 'pause') toast('Таймер на паузе');
      if (action === 'resume') toast('Таймер запущен');
      if (action === 'reset') toast('Таймер сброшен');
      if (action === 'reset-goal') toast('Полоска донатов сброшена');
      if (action === 'test-donation') toast('Тестовый донат отправлен');
      if (action === 'refresh') toast('Оверлей перезагружен');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const saveSettings = async (config: Record<string, unknown>) => {
    setSaving(true);
    try {
      await api.updateWidget(id, { config });
      const fresh = await api.widget(id);
      setDetail(fresh);
      setPreviewKey((key) => key + 1);
      toast('Настройки сохранены');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const openTime = () => {
    const total = Math.max(0, Math.floor(state?.remaining ?? 0));
    setTimeHours(String(Math.floor(total / 3600)));
    setTimeMinutes(String(Math.floor((total % 3600) / 60)));
    setTimeSeconds(String(total % 60));
    setTimeOpen(true);
  };

  const openRename = () => {
    setNameDraft(detail?.name ?? '');
    setRenameOpen(true);
  };

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    const name = nameDraft.trim();
    if (!name) return;
    try {
      await api.updateWidget(id, { name });
      setDetail((current) => (current ? { ...current, name } : current));
      setRenameOpen(false);
      toast('Название сохранено');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const rotateToken = async () => {    if (!window.confirm('Старая ссылка перестанет работать. Продолжить?')) return;
    try {
      const updated = await api.rotateToken(id);
      setDetail((current) => (current ? { ...current, ...updated } : current));
      toast('Ссылка обновлена');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const removeWidget = async () => {
    if (!window.confirm('Удалить виджет и всю историю донатов? Действие необратимо.')) return;
    try {
      await api.deleteWidget(id);
      toast('Виджет удалён');
      navigate('/');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  if (error) {
    return (
      <Card className="danger-card">
        <p>{error}</p>
        <Link to="/">Вернуться на дашборд</Link>
      </Card>
    );
  }

  if (!detail) return <PageLoader />;

  const state = detail.state;
  const tone = !state ? 'muted' : state.remaining <= 0 ? 'danger' : state.running ? 'ok' : 'warn';
  const label = !state
    ? 'нет данных'
    : state.remaining <= 0
      ? 'время вышло'
      : state.running
        ? 'идёт'
        : 'пауза';
  const shutdown = detail.manifest.obs?.shutdownWhenNotVisible;

  const back =
    view === 'menu' ? (
      <Link to="/" className="back-link" aria-label="Назад на дашборд">
        <ArrowLeft size={18} />
      </Link>
    ) : (
      <button
        type="button"
        className="back-link"
        aria-label="Назад в меню виджета"
        onClick={() => setView('menu')}
      >
        <ArrowLeft size={18} />
      </button>
    );

  return (
    <>
      <PageHead
        back={back}
        title={view === 'menu' ? detail.name : VIEW_TITLE[view]}
        subtitle={
          view === 'menu'
            ? `${detail.manifest.name} · ${detail.manifest.size.w}×${detail.manifest.size.h}`
            : detail.name
        }
        actions={
          <>
            <IconButton label="Переименовать виджет" onClick={openRename}>
              <Pencil size={16} />
            </IconButton>
            <StatusChip tone={tone}>{label}</StatusChip>
          </>
        }
      />

      {view === 'menu' ? (
        <>
          <Card className="summary-card">
            <div className="summary-top">
              <div>
                <div className="summary-timer">
                  {state ? formatTimer(state.remaining, state.timeFormat) : '—'}
                </div>
                <div className="summary-price">
                  {state ? `${formatMoney(state.price, state.currency)} / мин` : '—'}
                </div>
              </div>
            </div>

            <div className="summary-meta">
              <span>Полоска донатов</span>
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
          </Card>

          <Card className="control-card">
            <div className="control-bar">
              <Button
                variant={state?.running ? 'secondary' : 'primary'}
                icon={state?.running ? <Pause size={16} /> : <Play size={16} />}
                disabled={busy !== null || (!state?.running && (state?.remaining ?? 0) <= 0)}
                onClick={() => void run(state?.running ? 'pause' : 'resume')}
              >
                {state?.running ? 'Пауза' : 'Пуск'}
              </Button>

              <span className="control-sep" />

              <Button
                icon={<Minus size={16} />}
                disabled={busy !== null}
                onClick={() => void run('add-time', { seconds: -60 })}
              >
                1 мин
              </Button>
              <Button
                icon={<Plus size={16} />}
                disabled={busy !== null}
                onClick={() => void run('add-time', { seconds: 60 })}
              >
                1 мин
              </Button>
              <Button
                icon={<RotateCcw size={16} />}
                disabled={busy !== null}
                onClick={() => void run('reset')}
              >
                Сброс
              </Button>
              <Button icon={<Clock size={16} />} onClick={openTime}>
                Время
              </Button>
              <Button icon={<FlaskConical size={16} />} onClick={() => setTestOpen(true)}>
                Тест-донат
              </Button>
            </div>
          </Card>

          <div className="menu-grid">
            <MenuCard
              icon={<SlidersHorizontal size={20} />}
              title="Логика"
              text="Таймер, цена и полоска"
              onClick={() => setView('logic')}
            />
            <MenuCard
              icon={<Palette size={20} />}
              title="Дизайн"
              text="Пресеты и анимации — скоро"
              onClick={() => setView('design')}
            />
            <MenuCard
              icon={<HistoryIcon size={20} />}
              title="Донаты"
              text="История и повтор событий"
              onClick={() => setView('donations')}
            />
            <MenuCard
              icon={<Link2 size={20} />}
              title="Ссылка для OBS"
              text="Скопировать и инструкция"
              onClick={() => setLinkOpen(true)}
            />
            <MenuCard
              icon={<RefreshCw size={20} />}
              title="Обновить"
              text="Сбросить состояние в OBS"
              busy={busy === 'refresh'}
              onClick={() => void run('refresh')}
            />
          </div>

          <Card className="danger-card">
            <h2 className="card-title">Опасная зона</h2>
            <p className="muted">
              Удаление виджета необратимо: пропадут настройки и вся история донатов.
            </p>
            <Button variant="danger" icon={<Trash2 size={16} />} onClick={() => void removeWidget()}>
              Удалить виджет
            </Button>
          </Card>
        </>
      ) : null}

      {view === 'logic' ? (
        <>
          <SettingsForm
            manifest={detail.manifest}
            config={detail.config}
            saving={saving}
            groups={LOGIC_GROUPS}
            onSave={saveSettings}
          />
          <Card>
            <h2 className="card-title">Логика полоски донатов</h2>
            <p className="muted">
              Базовые параметры полоски уже выше. Расширенные правила — сегменты, отдельные цели,
              пересчёт и поведение — обсудим и добавим позже.
            </p>
          </Card>
        </>
      ) : null}

      {view === 'design' ? (
        <>
          <Card padded={false}>
            <div className="preview-head">
              <span>Превью · прозрачность и текущие настройки</span>
              <div className="preview-actions">
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<RefreshCw size={14} />}
                  onClick={() => setPreviewKey((key) => key + 1)}
                >
                  Обновить
                </Button>
                <a className="btn btn-ghost btn-sm" href={detail.url} target="_blank" rel="noreferrer">
                  <ExternalLink size={14} />
                  <span>Открыть</span>
                </a>
              </div>
            </div>
            <div className="preview-checker">
              <div className="preview-ratio">
                <iframe
                  key={previewKey}
                  src={`${detail.url}?scene=1&v=${previewKey}`}
                  title="Превью виджета"
                />
              </div>
            </div>
          </Card>

          <SettingsForm
            manifest={detail.manifest}
            config={detail.config}
            saving={saving}
            groups={DESIGN_GROUPS}
            onSave={saveSettings}
          />
          <Card className="placeholder-card">
            <span className="placeholder-icon">
              <Palette size={24} />
            </span>
            <div>
              <h2>Глубокие настройки дизайна</h2>
              <p className="muted">
                Скоро: пресеты, шрифты, анимации, фоны, положение элементов и отдельная тема для
                каждой сцены. Сейчас можно менять акцент, цвет текста, фон панели и плотность стекла.
              </p>
            </div>
          </Card>
        </>
      ) : null}

      {view === 'donations' ? (
        <Card>
          <DonationHistory widgetId={id} currency={state?.currency ?? 'RUB'} />
        </Card>
      ) : null}

      <Sheet open={linkOpen} onClose={() => setLinkOpen(false)} title="Ссылка для OBS">
        <p className="muted sheet-note">
          Добавьте источник «Браузер» и вставьте ссылку. Размер источника —{' '}
          {detail.manifest.size.w}×{detail.manifest.size.h}.
        </p>
        <p className="copy-label">Весь виджет · 1920×1080</p>
        <CopyField value={detail.url} />
        <p className="copy-label">Только цена · источник 640×220</p>
        <CopyField value={`${detail.url}?view=price`} />
        <p className="copy-label">Только полоска · источник 960×260</p>
        <CopyField value={`${detail.url}?view=goal`} />
        <ul className="hint-list">
          <li>
            «Не выключать источник, когда он не виден» — {shutdown ? 'можно не трогать' : 'включить'}.
          </li>
          <li>Фон прозрачный: виджет сам рисует стеклянную панель.</li>
          <li>Если OBS показывает старое состояние — нажмите «Обновить» в меню виджета.</li>
        </ul>
        <div className="sheet-actions">
          <Button variant="ghost" icon={<Link2 size={16} />} onClick={() => void rotateToken()}>
            Новая ссылка
          </Button>
          <Button variant="primary" onClick={() => setLinkOpen(false)}>
            Готово
          </Button>
        </div>
      </Sheet>

      <Sheet open={timeOpen} onClose={() => setTimeOpen(false)} title="Установить время">
        <form
          className="test-form"
          onSubmit={(event) => {
            event.preventDefault();
            const seconds =
              Number(timeHours) * 3600 + Number(timeMinutes) * 60 + Number(timeSeconds);
            void run('reset', { seconds: Number.isFinite(seconds) ? seconds : 0 });
            setTimeOpen(false);
          }}
        >
          <div className="time-grid">
            <Field label="Часы" htmlFor="time-hours">
              <TextInput
                id="time-hours"
                type="number"
                min={0}
                value={timeHours}
                onChange={(event) => setTimeHours(event.target.value)}
              />
            </Field>
            <Field label="Минуты" htmlFor="time-minutes">
              <TextInput
                id="time-minutes"
                type="number"
                min={0}
                max={59}
                value={timeMinutes}
                onChange={(event) => setTimeMinutes(event.target.value)}
              />
            </Field>
            <Field label="Секунды" htmlFor="time-seconds">
              <TextInput
                id="time-seconds"
                type="number"
                min={0}
                max={59}
                value={timeSeconds}
                onChange={(event) => setTimeSeconds(event.target.value)}
              />
            </Field>
          </div>
          <div className="sheet-actions">
            <Button type="button" variant="ghost" onClick={() => setTimeOpen(false)}>
              Отмена
            </Button>
            <Button type="submit" variant="primary">
              Установить
            </Button>
          </div>
        </form>
      </Sheet>

      <Sheet open={renameOpen} onClose={() => setRenameOpen(false)} title="Название виджета">
        <form className="test-form" onSubmit={saveName}>
          <Field label="Название" htmlFor="widget-name">
            <TextInput
              id="widget-name"
              value={nameDraft}
              autoFocus
              onChange={(event) => setNameDraft(event.target.value)}
            />
          </Field>
          <div className="sheet-actions">
            <Button type="button" variant="ghost" onClick={() => setRenameOpen(false)}>
              Отмена
            </Button>
            <Button type="submit" variant="primary">
              Сохранить
            </Button>
          </div>
        </form>
      </Sheet>

      <Sheet open={testOpen} onClose={() => setTestOpen(false)} title="Тестовый донат">
        <form
          className="test-form"
          onSubmit={(event) => {
            event.preventDefault();
            void run('test-donation', {
              name: testName,
              amount: Number(testAmount),
              message: testMessage,
            });
            setTestOpen(false);
          }}
        >
          <Field label="Ник" htmlFor="test-name">
            <TextInput
              id="test-name"
              value={testName}
              onChange={(event) => setTestName(event.target.value)}
            />
          </Field>
          <Field label="Сумма" htmlFor="test-amount">
            <TextInput
              id="test-amount"
              type="number"
              min={1}
              value={testAmount}
              onChange={(event) => setTestAmount(event.target.value)}
            />
          </Field>
          <Field label="Сообщение" htmlFor="test-message">
            <TextArea
              id="test-message"
              rows={2}
              value={testMessage}
              onChange={(event) => setTestMessage(event.target.value)}
              placeholder="Необязательно"
            />
          </Field>
          <div className="sheet-actions">
            <Button type="button" variant="ghost" onClick={() => setTestOpen(false)}>
              Отмена
            </Button>
            <Button type="submit" variant="primary">
              Отправить
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}

function MenuCard({
  icon,
  title,
  text,
  onClick,
  busy,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  onClick: () => void;
  busy?: boolean;
}) {
  return (
    <button type="button" className="menu-card" onClick={onClick} disabled={busy}>
      <span className="menu-icon">{busy ? <span className="spinner" /> : icon}</span>
      <span className="menu-text">
        <strong>{title}</strong>
        <span>{text}</span>
      </span>
      <ChevronRight size={18} />
    </button>
  );
}
