import { ListFilter } from 'lucide-react'

// The text filter above product grids and company lists
export default function FilterInput({ value, onChange, placeholder, label }) {
  return (
    <div className="relative mb-4">
      <ListFilter size={18} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-[#003580] pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="w-full pl-10 pr-2 py-3 text-sm sm:text-base text-ellipsis border-[3px] border-[#003580] rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#f0b44c] placeholder-gray-600"
      />
    </div>
  )
}
