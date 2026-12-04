import { PALETTE } from '@/lib/palette'

// Fila de muestras de color para elegir el de un proyecto o una label.
export function ColorPicker({
  value,
  onChange,
  small = false,
}: {
  value: string
  onChange: (color: string) => void
  small?: boolean
}) {
  return (
    <div className="flex gap-1" role="radiogroup" aria-label="Color">
      {PALETTE.map((color) => (
        <button
          key={color}
          type="button"
          role="radio"
          aria-checked={value.toLowerCase() === color}
          aria-label={color}
          onClick={() => onChange(color)}
          className={`rounded-full ${small ? 'size-4' : 'size-6'} ${value.toLowerCase() === color ? 'ring-2 ring-ring ring-offset-2' : ''}`}
          style={{ background: color }}
        />
      ))}
    </div>
  )
}
