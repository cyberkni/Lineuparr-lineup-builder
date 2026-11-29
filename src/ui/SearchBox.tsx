type Props = { value: string; onChange: (v: string) => void };

export function SearchBox({ value, onChange }: Props) {
  return (
    <input
      type="search"
      data-testid="SearchBox"
      aria-label="Search channels"
      placeholder="Search channels or aliases"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
