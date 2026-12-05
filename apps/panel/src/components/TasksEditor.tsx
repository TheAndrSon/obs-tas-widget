import { Plus, Trash2 } from 'lucide-react';
import type { SpinTask } from '@obs-widgets/core';
import { Button, IconButton, TextInput } from './ui';

export function TasksEditor({
  value,
  onChange,
}: {
  value: SpinTask[];
  onChange: (tasks: SpinTask[]) => void;
}) {
  const tasks = Array.isArray(value) ? value : [];
  const update = (index: number, patch: Partial<SpinTask>) => {
    onChange(tasks.map((task, current) => (current === index ? { ...task, ...patch } : task)));
  };
  const remove = (index: number) => {
    onChange(tasks.filter((_, current) => current !== index));
  };
  const add = () => {
    onChange([
      ...tasks,
      { id: crypto.randomUUID(), label: 'Новое задание', weight: 1 },
    ]);
  };

  return (
    <div className="tasks">
      {tasks.length === 0 ? (
        <p className="field-help">Заданий пока нет — рулетка не сможет крутиться.</p>
      ) : null}

      {tasks.map((task, index) => (
        <div className="task-row" key={task.id || index}>
          <TextInput
            value={task.label}
            aria-label={`Задание ${index + 1}`}
            onChange={(event) => update(index, { label: event.target.value })}
          />
          <TextInput
            value={task.imageUrl ?? ''}
            placeholder="Картинка (URL)"
            aria-label={`Картинка задания ${index + 1}`}
            onChange={(event) => update(index, { imageUrl: event.target.value })}
          />
          <TextInput
            type="number"
            min={1}
            step={1}
            value={task.weight}
            aria-label={`Вес задания ${index + 1}`}
            onChange={(event) => update(index, { weight: Number(event.target.value) })}
          />
          <IconButton label={`Удалить задание ${index + 1}`} onClick={() => remove(index)}>
            <Trash2 size={16} />
          </IconButton>
        </div>
      ))}

      <Button size="sm" icon={<Plus size={14} />} onClick={add}>
        Добавить задание
      </Button>
    </div>
  );
}
