// Los accesos por actividad de la home: una fila de pills debajo del
// buscador que lleva a cada actividad (/lugares/camping…). Se desliza de
// costado cuando no entra (en el celular); en la compu entran todas,
// centradas. Antes las actividades solo estaban en el desplegable del
// buscador.
import Link from "next/link"
import { ACTIVITIES, placesPath } from "@/lib/places"

export default function ActivityPills() {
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
          overflow-x: auto; scroll-snap-type: x proximity; scrollbar-width: none; justify-content: safe center;
        }
        .activity-pills ul::-webkit-scrollbar { display: none; }
        .activity-pills li { flex-shrink: 0; scroll-snap-align: start; }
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
      <ul>
        {ACTIVITIES.map(a => (
          <li key={a.slug}>
            <Link href={placesPath(a, null)} className="activity-pill">
              <span aria-hidden="true">{a.emoji}</span> {a.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
