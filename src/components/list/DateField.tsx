"use client";

/** Saves on leaving the field: a date being typed passes through others on its way. */
export function DateField({
  label,
  value,
  min,
  max,
  onCommit,
}: {
  label: string;
  /** YYYY-MM-DD */
  value: string | null;
  min?: string;
  max?: string;
  onCommit: (value: string | null) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm text-muted">
      {label}
      <input
        // A new value from the server replaces whatever was typed.
        key={value}
        type="date"
        defaultValue={value ?? ""}
        min={min ?? "1960-01-01"}
        max={max}
        onBlur={(e) => {
          const { value: typed, validity } = e.target;
          if (!validity.valid) return void e.target.reportValidity();
          if (typed !== (value ?? "")) onCommit(typed || null);
        }}
        className="field field-sm text-ink"
      />
    </label>
  );
}
