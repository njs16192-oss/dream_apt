import { formatDistance } from '../lib/format'
import { RADII, type Radius } from '../lib/mapParams'

export function RadiusSelector({ value, onChange }: { value: Radius; onChange: (next: Radius) => void }) {
  return (
    <div role="group" aria-label="반경" className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
      {RADII.map((radius) => (
        <button
          key={radius}
          type="button"
          aria-pressed={radius === value}
          onClick={() => onChange(radius)}
          className={`rounded-md px-3 py-1 font-medium transition-colors ${
            radius === value ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          {formatDistance(radius)}
        </button>
      ))}
    </div>
  )
}
