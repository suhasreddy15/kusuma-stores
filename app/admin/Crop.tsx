'use client'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const center = { x: 50, y: 50 }
const clamp = (value: number) => Math.max(0, Math.min(100, value))
function frame(
  image: HTMLImageElement,
  ratio: number,
  zoom: number,
  position: typeof center,
) {
  const w = image.naturalWidth,
    h = image.naturalHeight
  const width = Math.min(w, h * ratio) / zoom
  const height = width / ratio
  return {
    x: ((w - width) * position.x) / 100,
    y: ((h - height) * position.y) / 100,
    width,
    height,
  }
}

export default function Crop({
  src,
  label,
  cancel,
  apply,
}: {
  src: string
  label: string
  cancel: () => void
  apply: (file: File) => void
}) {
  const modal = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [image, setImage] = useState<HTMLImageElement>()
  const [shape, setShape] = useState(
    label === 'Banner photo' || label === 'hero'
      ? '2.5'
      : /before|after|process/i.test(label)
        ? '1.3333333333333333'
        : '0',
  )
  const [zoom, setZoom] = useState(1)
  const [position, place] = useState(center)
  const [error, say] = useState('')
  const [encoding, setEncoding] = useState(false)
  const drag = useRef<{ x: number; y: number; origin: typeof center } | null>(
    null,
  )
  useEffect(() => {
    const dialog = modal.current!
    dialog.showModal()
    const original = new Image()
    original.crossOrigin = 'anonymous'
    original.onload = () => setImage(original)
    original.onerror = () =>
      say('Could not load this photo for cropping. Try uploading it again.')
    original.src = src
    return () => {
      original.onload = original.onerror = null
      dialog.close()
    }
  }, [src])
  const ratio =
    Number(shape) || (image ? image.naturalWidth / image.naturalHeight : 1)
  const bounds = image && frame(image, ratio, zoom, position)
  useEffect(() => {
    const view = canvas.current
    if (!view || !image) return
    const { x, y, width, height } = frame(image, ratio, zoom, position)
    const scale = Math.min(1, 1000 / Math.max(width, height))
    view.width = Math.max(1, Math.round(width * scale))
    view.height = Math.max(1, Math.round(height * scale))
    view
      .getContext('2d')!
      .drawImage(image, x, y, width, height, 0, 0, view.width, view.height)
  }, [image, position, zoom, ratio])
  function save() {
    if (!image || !bounds) return
    setEncoding(true)
    const result = document.createElement('canvas')
    const { x, y, width, height } = bounds
    const scale = Math.min(1, 2400 / Math.max(width, height))
    result.width = Math.max(1, Math.round(width * scale))
    result.height = Math.max(1, Math.round(height * scale))
    result
      .getContext('2d')!
      .drawImage(image, x, y, width, height, 0, 0, result.width, result.height)
    result.toBlob(
      (blob) => {
        if (!modal.current?.open) return
        if (!blob || blob.size > 4000000) {
          say('This crop is too large. Zoom in or choose a smaller image.')
          setEncoding(false)
          return
        }
        apply(new File([blob], 'crop.webp', { type: blob.type }))
      },
      'image/webp',
      0.95,
    )
  }
  return createPortal(
    <dialog
      ref={modal}
      className="crop-dialog"
      aria-label="Crop photo"
      onCancel={cancel}
    >
      <h2>Crop photo</h2>
      <p>Drag to reposition or use the sliders. Applying uploads a new copy.</p>
      {error && <p role="alert">{error}</p>}
      {!image && !error && <p>Loading photo…</p>}
      {image && bounds && (
        <>
          <canvas
            ref={canvas}
            aria-label="Crop preview"
            onPointerDown={(e) => {
              if (!e.isPrimary) return
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { x: e.clientX, y: e.clientY, origin: position }
            }}
            onPointerMove={(e) => {
              const start = drag.current
              if (!start || !e.currentTarget.hasPointerCapture(e.pointerId))
                return
              const dx = image.naturalWidth - bounds.width,
                dy = image.naturalHeight - bounds.height
              place({
                x:
                  dx > 0.01
                    ? clamp(
                        start.origin.x -
                          ((e.clientX - start.x) * bounds.width * 100) /
                            (e.currentTarget.clientWidth * dx),
                      )
                    : 50,
                y:
                  dy > 0.01
                    ? clamp(
                        start.origin.y -
                          ((e.clientY - start.y) * bounds.height * 100) /
                            (e.currentTarget.clientHeight * dy),
                      )
                    : 50,
              })
            }}
            onLostPointerCapture={() => {
              drag.current = null
            }}
          />
          <label>
            Shape
            <select
              value={shape}
              onChange={(e) => {
                setShape(e.target.value)
                place(center)
              }}
            >
              <option value="0">Original</option>
              <option value="1">Square</option>
              <option value={4 / 3}>Landscape (4:3)</option>
              <option value=".75">Portrait (3:4)</option>
              <option value="2.5">Banner (5:2)</option>
            </select>
          </label>
          <label>
            Zoom
            <input
              type="range"
              min="1"
              max="4"
              step=".01"
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
            />
          </label>
          {(['x', 'y'] as const).map((axis) => (
            <label key={axis}>
              {axis === 'x' ? 'Horizontal' : 'Vertical'}
              <input
                type="range"
                disabled={
                  axis === 'x'
                    ? bounds.width >= image.naturalWidth - 0.01
                    : bounds.height >= image.naturalHeight - 0.01
                }
                value={position[axis]}
                onChange={(e) =>
                  place({ ...position, [axis]: Number(e.target.value) })
                }
              />
            </label>
          ))}
        </>
      )}
      <div className="row">
        <button onClick={cancel}>Cancel</button>
        <button
          onClick={() => {
            place(center)
            setZoom(1)
            setShape('0')
          }}
        >
          Reset
        </button>
        <button className="pill" disabled={!image || encoding} onClick={save}>
          Apply crop
        </button>
      </div>
    </dialog>,
    document.body,
  )
}
