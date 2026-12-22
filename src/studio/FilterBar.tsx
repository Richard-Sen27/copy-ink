export interface FilterOption<T extends string> {
  readonly value: T
  readonly label: string
  readonly count: number
}

export interface FilterBarProps<T extends string> {
  label: string
  value: T
  options: readonly FilterOption<T>[]
  onChange: (value: T) => void
}

/** A handful of filters with how much is behind each, so none leads to nothing. */
export function FilterBar<T extends string>({ label, value, options, onChange }: FilterBarProps<T>): React.ReactNode {
  const useful = options.filter((option) => option.value === 'all' || option.count > 0 || option.value === value)
  if (useful.length < 2) return null

  return (
    <div className="st-filter" role="group" aria-label={label}>
      {useful.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label} <span>{option.count.toLocaleString()}</span>
        </button>
      ))}
    </div>
  )
}
