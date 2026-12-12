export type WidgetGroup = {
  id: string;
  title: string;
  description: string;
  types: string[];
};

export const WIDGET_GROUPS: WidgetGroup[] = [
  {
    id: 'donations',
    title: 'Донаты и таймер',
    description: 'Таймер, цена минуты и полоска доната работают от одного потока донатов.',
    types: ['donate-timer', 'price-tag', 'goal-bar'],
  },
  {
    id: 'prizes',
    title: 'Призы и задания',
    description: 'Призовая полоска запускает рулетку, а рулетка пополняет очередь заданий.',
    types: ['prize-bar', 'roulette', 'queue'],
  },
  {
    id: 'auction',
    title: 'Аукцион',
    description: 'Колесо, лоты, таймер и правила текущего аукциона.',
    types: ['auction-wheel', 'auction-lots', 'auction-timer', 'auction-rules'],
  },
  {
    id: 'media',
    title: 'Медиа',
    description: 'Визуализация звука и информация о текущем треке.',
    types: ['equalizer', 'now-playing'],
  },
];

export const WIDGET_GROUP_BY_TYPE = new Map(
  WIDGET_GROUPS.flatMap((group) => group.types.map((type) => [type, group] as const)),
);

export function widgetGroup(type: string): WidgetGroup {
  return (
    WIDGET_GROUP_BY_TYPE.get(type) ?? {
      id: 'other',
      title: 'Другие виджеты',
      description: 'Самостоятельные виджеты без общей логики.',
      types: [],
    }
  );
}

export function widgetCountLabel(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} виджет`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} виджета`;
  return `${count} виджетов`;
}
