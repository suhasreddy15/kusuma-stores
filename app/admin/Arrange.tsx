'use client'
import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, GripVertical } from 'lucide-react'

export default function Arrange({
  items,
  reorder,
  label,
}: {
  items: { image: string; name: string }[]
  reorder: (from: number, to: number) => void
  label: string
}) {
  const list = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null)
  const [announcement, announce] = useState('')
  if (items.length < 2) return null
  function place(from: number, to: number) {
    if (from === to || to < 0 || to >= items.length) return
    reorder(from, to)
    announce(items[from].name + ' moved to position ' + (to + 1))
  }
  return (
    <div className="arrange" role="group" aria-label={label}>
      <p>{label} · Drag the grip or use the arrows</p>
      <div ref={list} className="arrange-grid">
        {items.map((item, i) => (
          <div
            className="arrange-item"
            key={i}
            data-target={drag?.to === i}
            data-source={drag?.from === i}
          >
            {item.image ? (
              <img draggable={false} src={item.image} alt="" loading="lazy" />
            ) : (
              <div />
            )}
            <small>{item.name || 'Untitled'}</small>
            <div>
              <button
                type="button"
                aria-label={'Move ' + item.name + ' earlier'}
                disabled={!i}
                onClick={() => place(i, i - 1)}
              >
                <ChevronLeft />
              </button>
              <span
                className="grip"
                aria-hidden="true"
                onPointerDown={(e) => {
                  if (
                    e.button !== 0 ||
                    !e.isPrimary ||
                    e.currentTarget.closest('fieldset:disabled')
                  )
                    return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  setDrag({ from: i, to: i })
                }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                  if (e.clientY < 65 || e.clientY > innerHeight - 65)
                    window.scrollBy({
                      top: e.clientY < 65 ? -16 : 16,
                      behavior: 'instant',
                    })
                  const hit = document
                    .elementFromPoint(e.clientX, e.clientY)
                    ?.closest('.arrange-item')
                  const to =
                    hit && hit.parentElement === list.current
                      ? Array.from(list.current!.children).indexOf(hit)
                      : -1
                  setDrag({ from: i, to })
                }}
                onPointerUp={() => {
                  if (drag?.from === i) place(i, drag.to)
                  setDrag(null)
                }}
                onLostPointerCapture={() => setDrag(null)}
              >
                <GripVertical />
              </span>
              <button
                type="button"
                aria-label={'Move ' + item.name + ' later'}
                disabled={i === items.length - 1}
                onClick={() => place(i, i + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        ))}
      </div>
      <output aria-live="polite">{announcement}</output>
    </div>
  )
}
