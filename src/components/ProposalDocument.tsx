import { useEffect, useMemo, useState } from 'react'
import { fetchLibSource } from '../lib/codeBlock'
import { buildProposalSrcDoc, usesChartLib } from '../lib/proposalDocument'

export default function ProposalDocument({ html, title }: { html: string; title: string }) {
  const needsChart = useMemo(() => usesChartLib(html), [html])
  const [chartSource, setChartSource] = useState<string | null>(null)

  useEffect(() => {
    if (needsChart) fetchLibSource('chartjs@4.6.3').then(setChartSource)
  }, [needsChart])

  const srcDoc = useMemo(
    () => (needsChart && chartSource === null ? null : buildProposalSrcDoc(html, chartSource ?? '')),
    [html, needsChart, chartSource],
  )

  if (srcDoc === null) return <div className="flex-1 bg-brand-cream" />
  return <iframe title={title} srcDoc={srcDoc} sandbox="allow-scripts" className="w-full flex-1 border-0 bg-brand-cream" />
}
