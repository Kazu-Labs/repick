import { useEffect, useRef, useState } from 'react'
export type Item = {
  key: string
  label: string
  x: number
  y: number
  width: number
  height: number
}
export function Frame({
  src,
  width,
  height,
  scale,
  inspect,
  pick,
  focus,
  items,
  sync,
  cropping,
  route,
}: {
  src?: string
  width: number
  height: number
  scale: number
  inspect: boolean
  pick: (i: Item) => void
  focus?: Item
  items?: Item[]
  sync?: boolean
  cropping?: boolean
  route: string
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const wrapper = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<Item>()
  const [load, loaded] = useState(0)
  const [scroll, scrolled] = useState(0)
  useEffect(() => {
    if (!focus) return
    const win = frame.current?.contentWindow
    const box = wrapper.current!
    const y = win?.scrollY ?? box.scrollTop
    if (focus.y < y || focus.y + focus.height > y + height) {
      const top = Math.max(0, focus.y + focus.height / 2 - height / 2)
      if (win) win.scrollTo(0, top)
      else if (!crop) box.scrollTop = top
    }
  }, [focus?.key, focus?.y, load, height])
  const crop = cropping ? focus : undefined
  const offset = crop ? Math.max(0, crop.y + crop.height / 2 - height / 2) : 0
  useEffect(() => {
    const win = frame.current?.contentWindow
    const box = wrapper.current!
    const target = win || box
    const update = () => {
      const y = win?.scrollY ?? box.scrollTop
      scrolled(y)
      if (sync)
        document.querySelectorAll<HTMLElement>('.sync').forEach((other) => {
          if (other === box) return
          const w = other.querySelector('iframe')?.contentWindow
          if (w) w.scrollTo(0, y)
          else other.scrollTop = y
        })
    }
    target.addEventListener('scroll', update)
    return () => target.removeEventListener('scroll', update)
  }, [sync, load, src])
  useEffect(() => {
    if (!inspect) setHover(undefined)
  }, [inspect, src])
  function locate(e: React.MouseEvent) {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - rect.left) / scale,
      y = (e.clientY - rect.top) / scale
    if (src)
      return items
        ?.filter(
          (i) =>
            i.x <= x && i.x + i.width >= x && i.y <= y + scroll && i.y + i.height >= y + scroll,
        )
        .at(-1)
    const doc = frame.current!.contentDocument!
    let el = doc.elementFromPoint(x, y)?.closest<HTMLElement>('[data-rw]')
    el = el?.closest<HTMLElement>('button[data-rw]') || el
    if (!el) return
    const bounds = el.getBoundingClientRect()
    return {
      key: el.dataset.rw!,
      label: el.getAttribute('aria-label') || el.innerText.slice(0, 38),
      x: bounds.x,
      y: bounds.y + scroll,
      width: bounds.width,
      height: bounds.height,
    }
  }
  const outline = hover || focus
  return (
    <div className="frame" style={{ width: width * scale, height: height * scale }}>
      <div style={{ width, height, transform: 'scale(' + scale + ')', transformOrigin: '0 0' }}>
        <div
          ref={wrapper}
          className={'page ' + (sync ? 'sync' : '')}
          style={{ width, height, overflow: crop ? 'hidden' : undefined }}
        >
          {src ? (
            <img
              alt="Saved version"
              width={width}
              src={src}
              style={{ transform: 'translateY(-' + offset + 'px)' }}
            />
          ) : (
            <iframe
              ref={frame}
              title="Live preview"
              src={route}
              width={width}
              height={height}
              onLoad={() => loaded((v) => v + 1)}
            />
          )}
        </div>
        {inspect && (
          <div
            className="picker"
            onWheel={(e) => {
              const win = frame.current?.contentWindow
              if (win) win.scrollBy(0, e.deltaY)
              else wrapper.current!.scrollBy(0, e.deltaY)
            }}
            onMouseMove={(e) => setHover(locate(e))}
            onMouseLeave={() => setHover(undefined)}
            onClick={(e) => {
              const hit = locate(e)
              if (hit) pick(hit)
            }}
          />
        )}
        {outline && (
          <div
            className="outline"
            style={{
              left: outline.x,
              top: outline.y - scroll - offset,
              width: outline.width,
              height: outline.height,
            }}
          />
        )}
      </div>
    </div>
  )
}
