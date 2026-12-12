import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Link2, Trash2, Upload } from 'lucide-react';
import { api, type MediaAsset } from '../api';
import { useConfirm } from './Confirm';
import { Sheet } from './Sheet';
import { Button, TextInput, useToast } from './ui';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function assetIsVideo(asset: MediaAsset): boolean {
  return asset.kind === 'video' || asset.mimeType.startsWith('video/');
}

function valueIsVideo(value: string): boolean {
  return /\.(mp4|webm|mov)(?:[?#].*)?$/i.test(value);
}

export function MediaPicker({
  value,
  onChange,
  label = 'Фоновое изображение',
  compact = false,
  kind = 'image',
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  compact?: boolean;
  kind?: 'image' | 'video' | 'any';
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [externalUrl, setExternalUrl] = useState('');

  const loadAssets = async () => {
    setLoading(true);
    try {
      setAssets(await api.media());
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void loadAssets();
  }, [open]);

  const upload = async (file?: File) => {
    if (!file) return;
    if (kind === 'image' && !file.type.startsWith('image/')) {
      toast('Выберите файл изображения', 'error');
      return;
    }
    if (kind === 'video' && !file.type.startsWith('video/')) {
      toast('Выберите видеофайл', 'error');
      return;
    }
    if (kind === 'any' && !file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      toast('Выберите изображение или видео', 'error');
      return;
    }
    const limit = file.type.startsWith('video/') ? 25 * 1024 * 1024 : 8 * 1024 * 1024;
    if (file.size > limit) {
      toast(
        file.type.startsWith('video/')
          ? 'Максимальный размер видео — 25 МБ'
          : 'Максимальный размер изображения — 8 МБ',
        'error',
      );
      return;
    }
    setUploading(true);
    try {
      const data = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
      const asset = await api.uploadMedia(file.name, file.type, data);
      setAssets((current) => [asset, ...current]);
      onChange(asset.url);
      toast(asset.kind === 'video' ? 'Видео добавлено в галерею' : 'Изображение добавлено в галерею');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const removeAsset = async (asset: MediaAsset) => {
    if (value === asset.url) {
      toast('Сначала уберите файл из этого поля', 'error');
      return;
    }
    if (
      !(await confirm({
        title: 'Удалить файл',
        message: `Удалить «${asset.name}» из галереи?`,
        confirmLabel: 'Удалить',
        danger: true,
      }))
    ) {
      return;
    }
    try {
      await api.deleteMedia(asset.id);
      setAssets((current) => current.filter((item) => item.id !== asset.id));
      toast('Файл удалён');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  return (
    <div className={`media-picker ${compact ? 'compact' : ''}`.trim()}>
      <div className="media-picker-current">
        {value ? (
          valueIsVideo(value) ? (
            <video src={value} muted loop playsInline autoPlay />
          ) : (
            <img src={value} alt="" />
          )
        ) : (
          <span className="media-picker-empty">
            <ImagePlus size={18} />
            Нет файла
          </span>
        )}
        <div className="media-picker-current-actions">
          <Button size="sm" variant="secondary" icon={<ImagePlus size={14} />} onClick={() => setOpen(true)}>
            Галерея
          </Button>
          {value ? (
            <Button size="sm" variant="ghost" onClick={() => onChange('')}>
              Убрать
            </Button>
          ) : null}
        </div>
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title={label} size="lg">
        <div className="media-library-toolbar">
          <div>
            <strong>Медиатека проекта</strong>
            <p className="muted">Файлы хранятся локально и доступны всем виджетам. Видео — до 25 МБ, изображения — до 8 МБ.</p>
          </div>
          <Button
            type="button"
            variant="primary"
            icon={uploading ? <span className="spinner" aria-hidden /> : <Upload size={16} />}
            loading={uploading}
            onClick={() => fileInput.current?.click()}
          >
            Загрузить
          </Button>
          <input
            ref={fileInput}
            className="media-file-input"
            type="file"
            accept={
              kind === 'image'
                ? 'image/png,image/jpeg,image/webp,image/gif'
                : kind === 'video'
                  ? 'video/mp4,video/webm,video/quicktime'
                  : 'image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime'
            }
            onChange={(event) => void upload(event.currentTarget.files?.[0])}
          />
        </div>

        <div className="media-gallery">
          {loading ? <p className="muted media-gallery-empty">Загружаем галерею…</p> : null}
          {!loading && assets.length === 0 ? (
            <div className="media-gallery-empty">
              <ImagePlus size={24} />
              <strong>Галерея пока пуста</strong>
              <span>Загрузите изображение или видео.</span>
            </div>
          ) : null}
          {assets.map((asset) => (
            <div
              className={`media-asset ${value === asset.url ? 'selected' : ''}`}
              key={asset.id}
            >
              <button
                type="button"
                className="media-asset-select"
                onClick={() => {
                  onChange(asset.url);
                  setOpen(false);
                }}
              >
                {assetIsVideo(asset) ? (
                  <video src={asset.url} muted loop playsInline autoPlay />
                ) : (
                  <img src={asset.url} alt="" loading="lazy" />
                )}
                <span>{asset.name}</span>
              </button>
              <button
                type="button"
                className="media-asset-delete"
                title="Удалить из галереи"
                aria-label={`Удалить ${asset.name}`}
                onClick={() => void removeAsset(asset)}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>

        <div className="media-external">
          <FieldExternalLabel />
          <div className="media-external-row">
            <TextInput
              value={externalUrl}
              onChange={(event) => setExternalUrl(event.target.value)}
              placeholder="https://…"
              aria-label="Ссылка на изображение"
            />
            <Button
              type="button"
              variant="ghost"
              icon={<Link2 size={15} />}
              disabled={!externalUrl.trim()}
              onClick={() => {
                onChange(externalUrl.trim());
                setOpen(false);
              }}
            >
              Использовать ссылку
            </Button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}

function FieldExternalLabel() {
  return <span className="field-label">Или использовать внешнюю ссылку</span>;
}
