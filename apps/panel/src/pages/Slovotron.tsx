import { Gamepad2 } from 'lucide-react';
import { Card, PageHead } from '../components/ui';

export default function SlovotronPage() {
  return (
    <>
      <PageHead
        title="Словотрон"
        subtitle="Будущий игровой режим для стрима. Пока зарезервировали раздел."
      />
      <Card>
        <div className="placeholder-card">
          <span className="placeholder-icon">
            <Gamepad2 size={24} />
          </span>
          <div>
            <h2>Словотрон скоро появится</h2>
            <p className="muted">
              Здесь будут слова, очки, раунды и донат-механики. Функционал добавим отдельной итерацией.
            </p>
          </div>
        </div>
      </Card>
    </>
  );
}
