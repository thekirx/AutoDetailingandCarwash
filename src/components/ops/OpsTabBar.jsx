import { useEffect, useRef, useState } from 'react'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'
import { tabOverflowEdges } from '@/components/ops/tabOverflow'
import { cn } from '@/lib/utils'

const FADE = '2rem'
function fadeMask({ start, end }) {
  if (!start && !end) return undefined
  const from = start ? `transparent, #000 ${FADE}` : '#000'
  const to = end ? `#000 calc(100% - ${FADE}), transparent` : '#000'
  const image = `linear-gradient(to right, ${from}, ${to})`
  return { maskImage: image, WebkitMaskImage: image }
}

function useOverflowEdges(count) {
  const ref = useRef(null)
  const [edges, setEdges] = useState({ start: false, end: false })
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const update = () => {
      const next = tabOverflowEdges(el)
      setEdges((prev) => (prev.start === next.start && prev.end === next.end ? prev : next))
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null
    ro?.observe(el)
    return () => {
      el.removeEventListener('scroll', update)
      ro?.disconnect()
    }
  }, [count])
  return [ref, edges]
}

/**
 * shadcn tab triggers — use inside a parent <Tabs value onValueChange>.
 * Every trigger is a 44px touch target (h-11) inside a 52px track.
 * When the tabs do not fit (phones), the edge that hides more tabs fades out, so the bar reads as scrollable (D-018).
 */
export default function OpsTabList({ tabs, className, 'aria-label': ariaLabel }) {
  const [ref, edges] = useOverflowEdges(tabs?.length || 0)
  if (!tabs?.length) return null

  return (
    <TabsList
      ref={ref}
      aria-label={ariaLabel}
      data-fade-start={edges.start ? 'true' : undefined}
      data-fade-end={edges.end ? 'true' : undefined}
      style={fadeMask(edges)}
      className={cn('inline-flex h-[3.25rem] w-full max-w-full justify-start gap-1 overflow-x-auto overflow-y-hidden p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden group-data-horizontal/tabs:h-[3.25rem] sm:w-auto', className)}
    >
      {tabs.map((item) => {
        const Icon = item.icon
        return (
          <TabsTrigger
            key={item.id}
            value={item.id}
            className="h-11 min-h-11 shrink-0 gap-2 px-3 sm:flex-initial sm:px-4"
          >
            {Icon ? <Icon aria-hidden /> : null}
            {item.label}
            {item.badge != null && item.badge !== '' ? (
              <span className="tabular-nums text-muted-foreground">({item.badge})</span>
            ) : null}
          </TabsTrigger>
        )
      })}
    </TabsList>
  )
}
