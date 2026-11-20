import { useState } from 'react'
import './HitlProposalCard.css'

export type HitlProposal = {
  id: string
  status: 'pending' | 'approved' | 'rejected'
  reason: string
  summary: string
  gcalOperations: unknown[]
  sputnikOperations: unknown[]
  createdAt: string
}

type Props = {
  proposal: HitlProposal
  onResolve: (
    id: string,
    status: 'approved' | 'rejected' | 'corrected',
    correction?: string,
  ) => void
}

export function HitlProposalCard({ proposal, onResolve }: Props) {
  const [correcting, setCorrecting] = useState(false)
  const [draft, setDraft] = useState(proposal.summary)

  return (
    <article className="hitl-card" data-testid="hitl-proposal">
      <header>
        <span>HITL PROPOSAL</span>
        <em>{proposal.id.slice(-8)}</em>
      </header>
      <p className="hitl-card__reason">{proposal.reason}</p>
      {correcting ? (
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} />
      ) : (
        <p className="hitl-card__summary">{proposal.summary}</p>
      )}
      <div className="hitl-card__ops">
        <span>gcal: {proposal.gcalOperations.length}</span>
        <span>sputnik: {proposal.sputnikOperations.length}</span>
      </div>
      <div className="hitl-card__actions">
        {correcting ? (
          <>
            <button
              type="button"
              className="hud-btn"
              onClick={() => {
                onResolve(proposal.id, 'corrected', draft.trim())
                setCorrecting(false)
              }}
            >
              Save correct
            </button>
            <button type="button" onClick={() => setCorrecting(false)}>
              Back
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="hud-btn hud-btn--ok"
              onClick={() => onResolve(proposal.id, 'approved')}
            >
              Apply
            </button>
            <button type="button" className="hud-btn" onClick={() => setCorrecting(true)}>
              ✏️ Correct
            </button>
            <button type="button" onClick={() => onResolve(proposal.id, 'rejected')}>
              Cancel
            </button>
          </>
        )}
      </div>
    </article>
  )
}
