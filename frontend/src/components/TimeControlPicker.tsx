import type { TimeControl } from '../api/types';

export const TIME_CONTROLS: { id: string; label: string; detail: string; value: TimeControl | null }[] = [
  { id: 'untimed', label: 'Untimed', detail: 'No clock', value: null },
  { id: '1+0', label: '1+0', detail: 'Bullet', value: { initialSeconds: 60, incrementSeconds: 0 } },
  { id: '3+2', label: '3+2', detail: 'Blitz', value: { initialSeconds: 180, incrementSeconds: 2 } },
  { id: '5+0', label: '5+0', detail: 'Blitz', value: { initialSeconds: 300, incrementSeconds: 0 } },
  { id: '10+0', label: '10+0', detail: 'Rapid', value: { initialSeconds: 600, incrementSeconds: 0 } },
  { id: '15+10', label: '15+10', detail: 'Rapid', value: { initialSeconds: 900, incrementSeconds: 10 } },
];

export function TimeControlPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <fieldset className="field">
      <legend>Time control</legend>
      <div className="chip-grid">
        {TIME_CONTROLS.map((tc) => (
          <label key={tc.id} className={`chip${value === tc.id ? ' selected' : ''}`}>
            <input type="radio" name="time-control" value={tc.id} checked={value === tc.id} onChange={() => onChange(tc.id)} />
            <span className="chip-label">{tc.label}</span>
            <span className="chip-detail">{tc.detail}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ColorPicker<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <fieldset className="field">
      <legend>Play as</legend>
      <div className="segmented">
        {options.map((o) => (
          <label key={o.value} className={`segment${value === o.value ? ' selected' : ''}`}>
            <input type="radio" name="color" value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
