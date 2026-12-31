'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react'
import Image from 'next/image'

type Point = { x: number; y: number }
const origin = { x: 0, y: 0 }
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export default function PhotoViewer({
  pictures,
  index,
  select,
  close,
}: {
  pictures: { src: string; label: string }[]
  index: number
  select: (index: number) => void
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const start = useRef({ point: origin, pan: origin, scale: 1, span: 0 })
  const [scale, setScale] = useState(1)
  const [pan, setPan] = useState(origin)
  const picture = pictures[index]
  useEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    return () => modal.close()
  }, [])
  function zoom(value: number, offset = pan) {
    const size = Math.min(4, Math.max(1, value))
    const { clientWidth: w, clientHeight: h } = stage.current!
    const bound = (v: number, length: number) => {
      const max = ((size - 1) * length) / 2
      return Math.min(max, Math.max(-max, v))
    }
    setScale(size)
    setPan({ x: bound(offset.x, w), y: bound(offset.y, h) })
  }
  function step(by: number) {
    zoom(1)
    pointers.current.clear()
    select((index + by + pictures.length) % pictures.length)
  }
  return createPortal(
    <dialog
      className="photo-viewer"
      aria-label="Photo viewer"
      ref={dialog}
      onCancel={(event) => {
        event.stopPropagation()
        close()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          close()
          return
        }
        if (e.key === 'ArrowRight') step(1)
        if (e.key === 'ArrowLeft') step(-1)
        if (e.key === '+' || e.key === '=') zoom(scale + 1)
        if (e.key === '-') zoom(scale - 1)
      }}
    >
      <div className="viewer-bar">
        <span aria-live="polite">
          {index + 1} / {pictures.length}
        </span>
        <button
          aria-label="Zoom out"
          disabled={scale <= 1}
          onClick={() => zoom(scale - 1)}
        >
          <ZoomOut />
        </button>
        <button aria-label="Reset zoom" onClick={() => zoom(1)}>
          {Math.round(scale * 100)}%
        </button>
        <button
          aria-label="Zoom in"
          disabled={scale >= 4}
          onClick={() => zoom(scale + 1)}
        >
          <ZoomIn />
        </button>
        <button aria-label="Close viewer" onClick={close}>
          <X />
        </button>
      </div>
      <div
        className="viewer-stage"
        ref={stage}
        onDoubleClick={() => zoom(scale > 1 ? 1 : 2)}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          const point = { x: e.clientX, y: e.clientY }
          pointers.current.set(e.pointerId, point)
          const [a, b] = pointers.current.values()
          start.current = { point, pan, scale, span: b ? distance(a, b) : 0 }
        }}
        onPointerMove={(e) => {
          if (!pointers.current.has(e.pointerId)) return
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          const [a, b] = pointers.current.values()
          const base = start.current
          if (b && base.span) zoom((base.scale * distance(a, b)) / base.span)
          else if (!base.span && scale > 1)
            zoom(scale, {
              x: base.pan.x + a.x - base.point.x,
              y: base.pan.y + a.y - base.point.y,
            })
        }}
        onPointerCancel={() => pointers.current.clear()}
        onPointerUp={(e) => {
          if (!pointers.current.delete(e.pointerId)) return
          const base = start.current
          if (scale !== 1 || base.span || pictures.length < 2) return
          const dx = e.clientX - base.point.x
          if (
            Math.abs(dx) > 45 &&
            Math.abs(dx) > Math.abs(e.clientY - base.point.y) * 1.4
          )
            step(dx < 0 ? 1 : -1)
        }}
      >
        <Image
          unoptimized
          fill
          draggable={false}
          alt={picture.label}
          src={picture.src}
          style={{
            transform: `translate(${pan.x}px,${pan.y}px) scale(${scale})`,
          }}
        />
      </div>
      <div className="viewer-bar">
        {pictures.length > 1 && (
          <button aria-label="Previous photo" onClick={() => step(-1)}>
            <ChevronLeft />
          </button>
        )}
        <p aria-live="polite">{picture.label}</p>
        {pictures.length > 1 && (
          <button aria-label="Next photo" onClick={() => step(1)}>
            <ChevronRight />
          </button>
        )}
      </div>
    </dialog>,
    document.body,
  )
}
