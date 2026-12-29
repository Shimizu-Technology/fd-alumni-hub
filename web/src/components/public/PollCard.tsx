import { useState } from 'react'
import { teamName } from '../../lib/gameView'
import type { PredictionPoll } from '../../lib/types'

/** Fan vote. The result bars sit behind the names, so voting never moves the page. */
export function PollCard({ poll, onVote }: { poll: PredictionPoll; onVote?: (poll: PredictionPoll, teamId: string) => Promise<void> }) {
  const [saving, setSaving] = useState<string | null>(null)
  async function choose(teamId: string) {
    if (!onVote || saving) return
    setSaving(teamId)
    try {
      await onVote(poll, teamId)
    } finally {
      setSaving(null)
    }
  }
  return (
    <div className="poll-card">
      <h3 className="fd-h3">{poll.question}</h3>
      <div className="poll-options">
        {poll.options.map((option) => (
          <button key={option.teamId} type="button" aria-pressed={option.selected} disabled={!onVote || !poll.open || saving !== null}
            onClick={() => void choose(option.teamId)}>
            <span className="poll-bar" style={{ transform: `scaleX(${(option.percent ?? 0) / 100})` }} aria-hidden="true" />
            <strong>{teamName(option)}</strong>
            <span>{option.percent ?? 0}% · {option.votes ?? 0} {option.votes === 1 ? 'vote' : 'votes'}</span>
          </button>
        ))}
      </div>
      <p>{!poll.open ? 'Voting is closed.' : poll.selectedTeamId ? 'Vote saved. Tap the other team to change it.' : 'No sign-in needed.'}</p>
    </div>
  )
}
