interface ChipGroupProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
}

export function ChipGroup({ label, options, selected, onChange }: ChipGroupProps) {
  const toggle = (opt: string) =>
    onChange(selected.includes(opt) ? selected.filter((s) => s !== opt) : [...selected, opt]);
  return (
    <fieldset className="chip-group">
      <legend>{label}</legend>
      <div className="chip-group__row">
        {options.map((opt) => (
          <button
            key={opt}
            type="button"
            className="chip"
            aria-pressed={selected.includes(opt)}
            onClick={() => toggle(opt)}
          >
            {opt}
          </button>
        ))}
        {selected.length > 0 && (
          <button type="button" className="chip chip--clear" onClick={() => onChange([])}>
            Clear
          </button>
        )}
      </div>
    </fieldset>
  );
}
