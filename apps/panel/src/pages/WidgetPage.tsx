import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ExternalLink,
  Eye,
  FlaskConical,
  History as HistoryIcon,
  Link2,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings as SettingsIcon,
  Trash2,
} from 'lucide-react';
import { formatMoney, formatSeconds } from '@obs-widgets/core';
import { api, type WidgetDetail } from '../api';
import { DonationHistory } from '../components/DonationHistory';
import { SettingsForm } from '../components/SettingsForm';
import { Sheet } from '../components/Sheet';
import {
  Button,
  Card,
  CopyField,
  Field,
  PageHead,
  PageLoader,
  StatusChip,
  TextArea,
  TextInput,
  useToast,
} from '../components/ui';

type Tab = 'settings' | 'preview' | 'donations';

export default function WidgetPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [detail, setDetail] = useState<WidgetDetail | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('settings');
  const [busy, setBusy] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const [testName, setTestName] = useState('Тестер');
  const [testAmount, setTestAmount] = useState('100');
  const [testMessage, setTestMessage] = useState('');

  useEffect(() => {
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
      toast('Настройки сохранены');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const rotateToken = async () => {
    if (!window.confirm('Старая ссылка перестанет работать. Продолжить?')) return;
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
        <Link to="/">Вернуться к виджетам</Link>
      </Card>
    );
  }

  if (!detail) return <PageLoader />;

  const state = detail.state;
  const tone = !state ? 'muted' : state.remaining <= 0 ? 'danger' : state.running ? 'ok' : 'warn';
  const label = !state ? 'нет данных' : state.remaining <= 0 ? 'время вышло' : state.running ? 'идёт' : 'пауза';
  const shutdown = detail.manifest.obs?.shutdownWhenNotVisible;

  return (
    <>
      <PageHead
        back={
          <Link to="/" className="back-link" aria-label="Назад к виджетам">
            <ArrowLeft size={18} />
          </Link>
        }
        title={detail.name}
        subtitle={`${detail.manifest.name} · ${detail.manifest.size.w}×${detail.manifest.size.h}`}
        actions={<StatusChip tone={tone}>{label}</StatusChip>}
      />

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
          <Button icon={<FlaskConical size={16} />} onClick={() => setTestOpen(true)}>
            Тест-донат
          </Button>

          <span className="control-timer">
            {state ? formatSeconds(state.remaining) : '—'}
            <em>{state ? `${formatMoney(state.price, state.currency)} / мин` : ''}</em>
          </span>
        </div>
      </Card>

      <Card>
        <div className="card-head">
          <h2 className="card-title">Ссылка для OBS</h2>
          <Button size="sm" variant="ghost" icon={<Link2 size={14} />} onClick={() => void rotateToken()}>
            Новая ссылка
          </Button>
        </div>
        <CopyField value={detail.url} />
        <ul className="hint-list">
          <li>Источники → «+» → Браузер, размер {detail.manifest.size.w}×{detail.manifest.size.h}.</li>
          <li>
            «Не выключать источник, когда он не виден» —{' '}
            {shutdown ? 'можно не трогать' : 'включить'}.
          </li>
          <li>Фон прозрачный: виджет сам рисует стеклянную панель.</li>
          <li>Если в OBS старая версия — добавьте `?v=2` к ссылке, чтобы сбросить кэш.</li>
        </ul>
      </Card>

      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'settings'}
          className={`tab ${tab === 'settings' ? 'active' : ''}`}
          onClick={() => setTab('settings')}
        >
          <SettingsIcon size={16} /> Настройки
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'preview'}
          className={`tab ${tab === 'preview' ? 'active' : ''}`}
          onClick={() => setTab('preview')}
        >
          <Eye size={16} /> Превью
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'donations'}
          className={`tab ${tab === 'donations' ? 'active' : ''}`}
          onClick={() => setTab('donations')}
        >
          <HistoryIcon size={16} /> Донаты
        </button>
      </div>

      {tab === 'settings' ? (
        <>
          <SettingsForm
            manifest={detail.manifest}
            config={detail.config}
            saving={saving}
            onSave={saveSettings}
          />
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

      {tab === 'preview' ? (
        <Card padded={false}>
          <div className="preview-head">
            <span>Превью 1920×1080 · прозрачный фон</span>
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
                src={`${detail.url}?v=${previewKey}`}
                title="Превью виджета"
                loading="lazy"
              />
            </div>
          </div>
        </Card>
      ) : null}

      {tab === 'donations' ? (
        <Card>
          <DonationHistory widgetId={id} currency={state?.currency ?? 'RUB'} />
        </Card>
      ) : null}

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
