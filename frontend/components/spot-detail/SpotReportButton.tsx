"use client"

// El botón de "Sugerir un cambio o avisar un error" de un lugar y las
// ventanas que abre (backend/reports.py y bug_reports.py).
import { useState } from "react"
import { createPortal } from "react-dom"
import dynamic from "next/dynamic"
import { useSession } from "next-auth/react"
import AuthModal from "@/components/layout/AuthModal"
import { BugReportModal } from "@/components/ui/BugReportButton"
import type { ReportSpot } from "@/lib/spotReport"

const SpotReportModal = dynamic(() => import("./SpotReportModal"), { ssr: false })

export default function SpotReportButton({ spot, className }: { spot: ReportSpot & { id: number }; className?: string }) {
  const { data: session } = useSession()
  const [view, setView] = useState<"report" | "login" | "page" | null>(null)
  const close = () => setView(null)
  return (
    <>
      <button type="button" className={className} onClick={() => setView("report")}>✏️ Sugerir un cambio o avisar un error</button>
      {view === "report" && createPortal(
        <SpotReportModal spot={spot} token={session?.id_token} onClose={close} onNeedLogin={() => setView("login")} onPageProblem={() => setView("page")} />,
        document.body,
      )}
      {view === "page" && <BugReportModal onClose={close} />}
      {view === "login" && <AuthModal onClose={close} reason="sugerir un cambio o avisar un error" />}
    </>
  )
}
