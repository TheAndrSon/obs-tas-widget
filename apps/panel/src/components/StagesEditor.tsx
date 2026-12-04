import { Plus, Trash2 } from 'lucide-react';
import { Button, IconButton, TextInput } from './ui';

export function StagesEditor({
  value,
  onChange,
}: {
  value: number[];
  onChange: (stages: number[]) => void;
}) {
  const stages = Array.isArray(value) ? value : [];

  const update = (index: number, next: number) => {
    onChange(stages.map((stage, current) => (current === index ? next : stage)));
  };

  const remove = (index: number) => {
    onChange(stages.filter((_, current) => current !== index));
  };

  const add = () => {
    const last = stages[stages.length - 1] ?? 0;
    onChange([...stages, last > 0 ? last + 10_000 : 10_000]);
  };

  return (
    <div className="stages">
      {stages.length === 0 ? (
        <p className="field-help">Этапов пока нет — полоска идёт до одной цели из «Шкала полоски донатов».</p>
      ) : null}

      {stages.map((stage, index) => (
        <div className="stage-row" key={index}>
          <span className="stage-num">Этап {index + 1}</span>
          <TextInput
            type="number"
            min={1}
            step={100}
            value={stage}
            aria-label={`Сумма этапа ${index + 1}`}
            onChange={(event) => update(index, Number(event.target.value))}
          />
          <IconButton label={`Удалить этап ${index + 1}`} onClick={() => remove(index)}>
            <Trash2 size={16} />
          </IconButton>
        </div>
      ))}

      <Button size="sm" icon={<Plus size={14} />} onClick={add}>
        Добавить этап
      </Button>
    </div>
  );
}
