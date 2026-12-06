import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AudioLines, Music2, Plus, Sparkles } from 'lucide-react';
import type { WidgetManifest } from '@obs-widgets/core';
import { api } from '../api';
import { Button, Card, EmptyState, PageHead, PageLoader, useToast } from '../components/ui';
import { WIDGET_GROUPS, widgetCountLabel, widgetGroup } from '../widget-groups';

const BETA_WIDGETS = [
  {
    id: 'equalizer',
    name: 'Эквалайзер',
    description:
      'Реактивные полосы или радиальная визуализация звука для OBS. Бета — источник звука и стиль ещё обсуждаются.',
    icon: AudioLines,
    size: '1920×1080',
  },
  {
    id: 'now-playing',
    name: 'Сейчас играет',
    description:
      'Трек, исполнитель и обложка из подключённого источника. Бета — уточняем, откуда брать данные.',
    icon: Music2,
    size: '640×180',
  },
];

export default function Catalog() {
  const navigate = useNavigate();
  const toast = useToast();
  const [manifests, setManifests] = useState<WidgetManifest[] | null>(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState<string | null>(null);

  useEffect(() => {
    api
      .catalog()
      .then(setManifests)
      .catch((reason: Error) => setError(reason.message));
  }, []);

  const add = async (type: string) => {
    setCreating(type);
    try {
      await api.createWidget(type);
      toast('Виджет добавлен на дашборд');
      navigate('/');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setCreating(null);
    }
  };

  const groups = WIDGET_GROUPS.map((group) => ({
    group,
    items: (manifests ?? [])
      .filter((manifest) => widgetGroup(manifest.id).id === group.id)
      .sort((a, b) => group.types.indexOf(a.id) - group.types.indexOf(b.id)),
  })).filter((entry) => entry.items.length > 0);

  const other = (manifests ?? []).filter((manifest) => widgetGroup(manifest.id).id === 'other');
  if (other.length > 0) {
    groups.push({
      group: {
        id: 'other',
        title: 'Другие виджеты',
        description: 'Самостоятельные виджеты без общей логики.',
        types: [],
      },
      items: other,
    });
  }

  const beta = BETA_WIDGETS.filter(
    (widget) => !(manifests ?? []).some((manifest) => manifest.id === widget.id),
  );

  return (
    <>
      <PageHead
        title="Виджеты"
        subtitle="Каталог: связанные виджеты собраны в группы по общей логике"
      />

      {error ? <Card className="danger-card">{error}</Card> : null}
      {!manifests && !error ? <PageLoader /> : null}

      {manifests && manifests.length === 0 && beta.length === 0 ? (
        <Card>
          <EmptyState icon={<Sparkles size={28} />} title="Каталог пуст" text="Скоро здесь появятся виджеты." />
        </Card>
      ) : null}

      {groups.map(({ group, items }) => (
        <section className="catalog-group" key={group.id}>
          <div className="catalog-group-head">
            <div>
              <h2>{group.title}</h2>
              <p>{group.description}</p>
            </div>
            <span className="catalog-group-count">{widgetCountLabel(items.length)}</span>
          </div>

          <div className="catalog-grid">
            {items.map((manifest) => (
              <article className="catalog-card" key={manifest.id}>
                <div className="catalog-preview">
                  <iframe
                    src={`/preview/${manifest.id}`}
                    title={`Превью: ${manifest.name}`}
                    loading="lazy"
                    tabIndex={-1}
                  />
                </div>

                <div className="catalog-body">
                  <div className="catalog-title">
                    <h2>{manifest.name}</h2>
                    <span className="catalog-size">
                      {manifest.size.w}×{manifest.size.h}
                    </span>
                  </div>
                  <p>{manifest.description ?? 'Виджет для OBS.'}</p>
                  <Button
                    variant="primary"
                    icon={<Plus size={16} />}
                    loading={creating === manifest.id}
                    disabled={creating !== null}
                    onClick={() => void add(manifest.id)}
                  >
                    Добавить
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}

      {beta.length > 0 ? (
        <section className="catalog-group">
          <div className="catalog-group-head">
            <div>
              <h2>Скоро в бете</h2>
              <p>Карточки для обсуждения: настройки дизайна добавим после выбора источника данных.</p>
            </div>
            <span className="catalog-group-count">{widgetCountLabel(beta.length)}</span>
          </div>

          <div className="catalog-grid">
            {beta.map((widget) => {
              const Icon = widget.icon;
              return (
                <article className="catalog-card catalog-card-beta" key={widget.id}>
                  <div className="catalog-preview">
                    <div className="beta-preview-icon">
                      <Icon size={34} strokeWidth={1.6} />
                    </div>
                  </div>
                  <div className="catalog-body">
                    <div className="catalog-title">
                      <h2>{widget.name}</h2>
                      <span className="catalog-badge">Бета</span>
                    </div>
                    <p>{widget.description}</p>
                    <Button variant="secondary" disabled>
                      Скоро
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
    </>
  );
}
