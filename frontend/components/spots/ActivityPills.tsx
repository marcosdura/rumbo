"use client"

// Los accesos por actividad de la home: una fila de pills debajo del
// buscador que lleva a cada actividad (/lugares/camping…). En la compu entran
// todas, centradas. Cuando no entran (en el celular) la fila no tiene fin:
// las pills se repiten (COPIES veces) y, al acercarse a un borde, el scroll
// salta una tanda entera para el otro lado; como las tandas son iguales, el
// salto no se ve. Hacia la izquierda o hacia la derecha se vuelve a llegar
// al mismo lugar. Las copias no se leen ni se tabulan: para el lector de
// pantalla hay una sola tanda.
import Link from "next/link"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { ACTIVITIES, placesPath } from "@/lib/places"

const COPIES = 3

// El ancho de una tanda: de la primera pill de una a la primera de la otra
// (incluye el espacio entre pills).
function setWidth(ul: HTMLUListElement): number {
  const first = ul.children[0] as HTMLElement | undefined
  const next = ul.children[ACTIVITIES.length] as HTMLElement | undefined
  return first && next ? next.offsetLeft - first.offsetLeft : 0
}

export default function ActivityPills() {
  const ref = useRef<HTMLUListElement>(null)
  const [loop, setLoop] = useState(false)

  // ¿Entran todas? Si no, a dar vueltas. Se vuelve a mirar al cambiar el ancho.
  useEffect(() => {
    const ul = ref.current
    if (!ul) return
    const check = () => {
      const overflows = loop ? setWidth(ul) > ul.clientWidth : ul.scrollWidth > ul.clientWidth + 1
      setLoop(overflows)
    }
    check()
    if (typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(check)
    ro.observe(ul)
    return () => ro.disconnect()
  }, [loop])

  // Al empezar a dar vueltas, arranca en la tanda del medio: hay lugar para
  // los dos lados.
  useLayoutEffect(() => {
    const ul = ref.current
    if (loop && ul) ul.scrollLeft = setWidth(ul)
  }, [loop])

  function onScroll() {
    const ul = ref.current
    if (!loop || !ul) return
    const w = setWidth(ul)
    if (w <= 0) return
    if (ul.scrollLeft < w * 0.5) ul.scrollLeft += w
    else if (ul.scrollLeft > w * 1.5) ul.scrollLeft -= w
  }

  const copies = loop ? COPIES : 1
  return (
    <nav className="activity-pills" aria-label="Explorar por actividad">
      <style>{`
        .activity-pills {
          margin: 18px auto 0; max-width: 1000px; position: relative;
          /* Los bordes se desvanecen: se ve que sigue de costado. */
          -webkit-mask-image: linear-gradient(to right, transparent 0, #000 16px, #000 calc(100% - 16px), transparent 100%);
                  mask-image: linear-gradient(to right, transparent 0, #000 16px, #000 calc(100% - 16px), transparent 100%);
        }
        .activity-pills ul {
          list-style: none; margin: 0; padding: 4px 16px; display: flex; gap: 8px;
          overflow-x: auto; scrollbar-width: none; justify-content: safe center;
        }
        .activity-pills ul::-webkit-scrollbar { display: none; }
        .activity-pills li { flex-shrink: 0; }
        .activity-pill {
          display: inline-flex; align-items: center; gap: 6px; padding: 8px 16px; border-radius: 999px;
          background: rgba(255,255,255,0.14); border: 1px solid rgba(255,255,255,0.25); color: #fff;
          font-size: 14px; font-weight: 600; text-decoration: none; white-space: nowrap;
          transition: background 0.2s, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .activity-pill:hover { background: rgba(255,255,255,0.26); transform: translateY(-1px); }
        .activity-pill:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
        @media (prefers-reduced-motion: reduce) { .activity-pill { transition: none; } }
      `}</style>
      <ul ref={ref} onScroll={onScroll}>
        {Array.from({ length: copies }, (_, c) => ACTIVITIES.map(a => {
          // La tanda "real" es la del medio (o la única).
          const copy = loop && c !== 1
          return (
            <li key={`${c}-${a.slug}`} aria-hidden={copy || undefined}>
              <Link href={placesPath(a, null)} className="activity-pill" tabIndex={copy ? -1 : undefined}>
                <span aria-hidden="true">{a.emoji}</span> {a.name}
              </Link>
            </li>
          )
        }))}
      </ul>
    </nav>
  )
}
