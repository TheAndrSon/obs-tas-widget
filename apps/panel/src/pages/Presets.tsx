import { useEffect, useMemo, useState } from 'react';
import { Layers, Plus, Trash2 } from 'lucide-react';
import type { DesignPreset, WidgetManifest } from '@obs-widgets/core';
import { api, type WidgetSummary } from '../api';
import {
  Button,
  Card,
  EmptyState,
  Field,
  PageHead,
  PageLoader,
  Select,
  TextInput,
  useToast,
} from '../components/ui';
import { Sheet } from '../components/Sheet';
import { useConfirm } from '../components/Confirm';

export default function Presets() {
  const toast = useToast();
  const confirm = useConfirm();
  const [manifests, setManifests] = useState<WidgetManifest[] | null>(null);
  const [widgets, setWidgets] = useState<WidgetSummary[]>([]);
  const [presets, setPresets] = useState<DesignPreset[]>([]);
  const [type, setType] = useState('');
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [catalog, widgetList, presetList] = await Promise.all([
        api.catalog(),
        api.widgets(),
        api.presets(),
      ]);
      setManifests(catalog);
      setWidgets(widgetList);
      setPresets(presetList);
      setType((current) => current || catalog[0]?.id || '');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const typeWidgets = useMemo(
    () => widgets.filter((widget) => widget.type === type),
    [widgets, type],
  );
  const typePresets = useMemo(
    () => presets.filter((preset) => preset.widgetType === type),
    [presets, type],
  );
  const manifest = manifests?.find((item) => item.id === type);

  const openCreate = () => {
    setName('');
    setSourceId(typeWidgets[0]?.id ?? '');
    setOpen(true);
  };

  const create = async () => {
    const widget = typeWidgets.find((item) => item.id === sourceId);
    if (!widget) {
      toast('Сначала добавьте виджет этого типа', 'error');
      return;
    }
    setSaving(true);
    try {
      const detail = await api.widget(widget.id);
      const config = (detail.config.appearance ?? {}) as DesignPreset['config'];
      const preset = await api.createPreset(name || `${manifest?.name ?? 'Виджет'} — пресет`, type, config);
      setPresets((current) => [preset, ...current]);
      setOpen(false);
      toast('Пресет создан');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (preset: DesignPreset) => {
    if (
      !(await confirm({
        title: 'Удалить пресет',
        message: `Удалить «${preset.name}»? Виджеты, к которым он применялся, не изменятся.`,
        confirmLabel: 'Удалить',
        danger: true,
      }))
    ) {
      return;
    }
    try {
      await api.deletePreset(preset.id);
      setPresets((current) => current.filter((item) => item.id !== preset.id));
      toast('Пресет удалён');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  if (loading && !manifests) return <PageLoader />;

  return (
    <>
      <PageHead
        title="Пресеты"
        subtitle="Визуальные пресеты дизайна. Пока без конструктора — сохранение текущего вида виджета и применение к другим."
      />

      <Card className="presets-toolbar">
        <Field label="Тип виджета" htmlFor="preset-type">
          <Select
            id="preset-type"
            value={type}
            onChange={(event) => setType(event.target.value)}
          >
            {manifests?.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
        </Field>
        <Button variant="primary" icon={<Plus size={16} />} onClick={openCreate}>
          Создать пресет
        </Button>
      </Card>

      <div className="presets-heading">
        <div>
          <h2>{manifest?.name ?? 'Пресеты'}</h2>
          <p className="muted">Сохранённые варианты оформления этого типа виджета.</p>
        </div>
        <span className="catalog-group-count">{typePresets.length}</span>
      </div>

      {typePresets.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Layers size={28} />}
            title="Пресетов пока нет"
            text="Настройте виджет в разделе «Дизайн» или создайте пресет из текущего вида здесь."
            action={
              <Button variant="primary" icon={<Plus size={16} />} onClick={openCreate}>
                Создать пресет
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="preset-grid">
          {typePresets.map((preset) => (
            <article className="preset-card" key={preset.id}>
              <div
                className="preset-swatch"
                style={{
                  background: `linear-gradient(135deg, ${preset.config.tint ?? '#17121F'}, ${preset.config.accent ?? '#A78BFA'})`,
                }}
              >
                <Layers size={28} />
              </div>
              <div className="preset-body">
                <strong>{preset.name}</strong>
                <span>{new Date(preset.createdAt).toLocaleString('ru-RU')}</span>
                <Button size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={() => void remove(preset)}>
                  Удалить
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title="Новый пресет">
        <div className="preset-form">
          <Field label="Название" htmlFor="preset-name">
            <TextInput
              id="preset-name"
              value={name}
              maxLength={64}
              placeholder={`${manifest?.name ?? 'Виджет'} — пресет`}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Взять оформление из виджета" htmlFor="preset-source">
            <Select
              id="preset-source"
              value={sourceId}
              onChange={(event) => setSourceId(event.target.value)}
            >
              {typeWidgets.length === 0 ? <option value="">Нет виджетов этого типа</option> : null}
              {typeWidgets.map((widget) => (
                <option key={widget.id} value={widget.id}>
                  {widget.name}
                </option>
              ))}
            </Select>
          </Field>
          <p className="muted">Сохраняется только оформление, логика и данные виджета не копируются.</p>
          <div className="sheet-actions">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Отмена
            </Button>
            <Button variant="primary" loading={saving} disabled={!sourceId} onClick={() => void create()}>
              Создать
            </Button>
          </div>
        </div>
      </Sheet>
    </>
  );
}
