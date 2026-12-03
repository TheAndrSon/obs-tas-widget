import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Sparkles } from 'lucide-react';
import type { WidgetManifest } from '@obs-widgets/core';
import { api } from '../api';
import { Button, Card, EmptyState, PageHead, PageLoader, useToast } from '../components/ui';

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

  return (
    <>
      <PageHead
        title="Виджеты"
        subtitle="Каталог: посмотрите превью и добавьте виджет на дашборд"
      />

      {error ? <Card className="danger-card">{error}</Card> : null}
      {!manifests && !error ? <PageLoader /> : null}

      {manifests && manifests.length === 0 ? (
        <Card>
          <EmptyState icon={<Sparkles size={28} />} title="Каталог пуст" text="Скоро здесь появятся виджеты." />
        </Card>
      ) : null}

      <div className="catalog-grid">
        {manifests?.map((manifest) => (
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
    </>
  );
}
