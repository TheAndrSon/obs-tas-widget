import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, FlaskConical, Plug, Send, TriangleAlert } from 'lucide-react';
import { api, type WidgetSummary } from '../api';
import {
  Button,
  Card,
  EmptyState,
  Field,
  NumberInput,
  PageHead,
  PageLoader,
  Select,
  StatusChip,
  Switch,
  TextArea,
  TextInput,
  useToast,
} from '../components/ui';

const DONOR_NAMES = [
  'Nikita', 'Mira', 'Kasper', 'Sonya', 'Artyom', 'Lera',
  'Dmitry', 'Kira', 'Max', 'Alina', 'Roma', 'Vika',
];

const DONATION_MESSAGES = [
  'На стрим!', 'Продлеваем эфир', 'За хороший вечер', 'Держи ещё час',
  'Спасибо за контент', 'На новую игру', 'Пусть таймер не кончается',
  'За музыку', 'Лови поддержку', 'До конца эфира',
];

function randomItem<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

function randomAmount(): number {
  return Math.round((Math.random() * 1450 + 50) / 10) * 10;
}

const PROVIDERS = [
  { value: 'donationalerts', label: 'DonationAlerts' },
  { value: 'donatepay', label: 'DonatePay' },
  { value: 'donatex', label: 'DonateX' },
  { value: 'donli', label: 'Donli' },
  { value: 'custom', label: 'Другая площадка' },
];

const INTEGRATIONS = [
  { id: 'donationalerts', name: 'DonationAlerts', text: 'Донаты и алерты через API', state: 'planned' },
  { id: 'donatepay', name: 'DonatePay', text: 'Донаты через API', state: 'planned' },
  { id: 'donatex', name: 'DonateX', text: 'API, вебхуки и SignalR', state: 'planned' },
  { id: 'donli', name: 'Donli', text: 'Универсальный вебхук', state: 'planned' },
  { id: 'twitch', name: 'Twitch', text: 'Подписки, фолловеры, чат', state: 'planned' },
  { id: 'youtube', name: 'YouTube', text: 'Чат и события', state: 'planned' },
  { id: 'obs', name: 'OBS WebSocket', text: 'Сцены и источники', state: 'local' },
];

export default function Integrations() {
  const toast = useToast();
  const [widgets, setWidgets] = useState<WidgetSummary[] | null>(null);
  const [widgetId, setWidgetId] = useState('');
  const [provider, setProvider] = useState('donationalerts');
  const [name, setName] = useState('Тестер');
  const [amount, setAmount] = useState('100');
  const [message, setMessage] = useState('Тестовый донат');
  const [sending, setSending] = useState(false);
  const [randomize, setRandomize] = useState(false);
  const [last, setLast] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    api
      .widgets()
      .then((list) => {
        setWidgets(list);
        const timer = list.find((widget) => widget.type === 'donate-timer');
        if (timer) setWidgetId(timer.id);
      })
      .catch((reason: Error) => toast(reason.message, 'error'));
  }, [toast]);

  const timers = (widgets ?? []).filter((widget) => widget.type === 'donate-timer');

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!widgetId) return;

    let finalProvider = provider;
    let finalName = name;
    let finalAmount = amount;
    let finalMessage = message;

    if (randomize) {
      finalProvider = randomItem(PROVIDERS).value;
      finalName = randomItem(DONOR_NAMES);
      finalAmount = String(randomAmount());
      finalMessage = randomItem(DONATION_MESSAGES);
      setProvider(finalProvider);
      setName(finalName);
      setAmount(finalAmount);
      setMessage(finalMessage);
    }

    setSending(true);
    try {
      const result = await api.action(widgetId, 'test-donation', {
        provider: finalProvider,
        name: finalName,
        amount: Number(finalAmount),
        message: finalMessage,
      });
      setLast({
        ok: true,
        text: `Донат отправлен: ${finalName}, ${finalAmount}, ${PROVIDERS.find((item) => item.value === finalProvider)?.label ?? finalProvider}`,
      });
      toast(randomize ? 'Сгенерирован новый донат' : 'Тестовый донат отправлен');
    } catch (reason) {
      setLast({ ok: false, text: (reason as Error).message });
      toast((reason as Error).message, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <PageHead
        title="Интеграции"
        subtitle="Донатные площадки, стриминговые сервисы и тестовая отправка"
      />

      <div className="integration-grid">
        {INTEGRATIONS.map((integration) => (
          <Card key={integration.id} className="integration-card">
            <span className="integration-icon">
              <Plug size={18} />
            </span>
            <div className="integration-text">
              <strong>{integration.name}</strong>
              <span>{integration.text}</span>
            </div>
            {integration.state === 'local' ? (
              <StatusChip tone="ok">локально</StatusChip>
            ) : (
              <StatusChip tone="muted">скоро</StatusChip>
            )}
          </Card>
        ))}
      </div>

      <Card>
        <div className="card-head">
          <h2 className="card-title">Тестовый донат</h2>
          <FlaskConical size={18} className="muted" />
        </div>
        <p className="muted integration-note">
          Имитация события от выбранной площадки. Донат идёт в настоящий таймер и историю, поэтому
          можно проверить начисление времени, полоску и всплывашку.
        </p>

        {!widgets ? <PageLoader /> : null}

        {widgets && timers.length === 0 ? (
          <EmptyState
            icon={<TriangleAlert size={26} />}
            title="Нет донат-тикера"
            text="Сначала добавьте донат-тикер в каталоге, потом возвращайтесь сюда."
          />
        ) : null}

        {timers.length > 0 ? (
          <form className="test-form" onSubmit={send}>
            <Switch
              checked={randomize}
              onChange={setRandomize}
              label="Генерация донатов"
              help="При каждом нажатии подставляет случайного донора, площадку, сумму и сообщение."
            />

            <div className="form-grid">
              <Field label="Виджет" htmlFor="test-widget">
                <Select
                  id="test-widget"
                  value={widgetId}
                  onChange={(event) => setWidgetId(event.target.value)}
                >
                  {timers.map((widget) => (
                    <option key={widget.id} value={widget.id}>
                      {widget.name}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Площадка" htmlFor="test-provider">
                <Select
                  id="test-provider"
                  value={provider}
                  onChange={(event) => setProvider(event.target.value)}
                >
                  {PROVIDERS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Ник" htmlFor="test-donor">
                <TextInput
                  id="test-donor"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </Field>

              <Field label="Сумма" htmlFor="test-sum">
                <NumberInput
                  id="test-sum"
                  min={1}
                  value={Number(amount) || 1}
                  onChange={(value) => setAmount(String(value))}
                />
              </Field>
            </div>

            <Field label="Сообщение" htmlFor="test-text">
              <TextArea
                id="test-text"
                rows={2}
                maxLength={350}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />
            </Field>

            <div className="test-actions">
              <Button type="submit" variant="primary" icon={<Send size={16} />} loading={sending}>
                Отправить тестовый донат
              </Button>
              {last ? (
                <span className={`test-result ${last.ok ? 'ok' : 'error'}`}>
                  {last.ok ? <CheckCircle2 size={16} /> : <TriangleAlert size={16} />}
                  {last.text}
                </span>
              ) : null}
            </div>
          </form>
        ) : null}
      </Card>
    </>
  );
}
