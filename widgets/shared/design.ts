export const designPreview =
  new URLSearchParams(location.search).get('design') === '1';

/**
 * В режиме живого превью серверные state-сообщения не должны затирать
 * несохранённые настройки дизайна. Первый hello применяем, дальше — только
 * preview-config из панели.
 */
export function shouldApplyLiveState(type: string): boolean {
  return type !== 'state' || !designPreview;
}
