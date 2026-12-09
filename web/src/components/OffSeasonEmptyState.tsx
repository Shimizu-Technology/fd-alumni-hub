import { Link } from 'react-router-dom'
import { IconArrowRight } from './Icons'
import { EmptyState } from './ui'

export function OffSeasonEmptyState({
  title,
  description,
}: {
  title: string
  description: string
}) {
  return (
    <EmptyState
      title={title}
      description={description}
      action={
        <div className="hero-actions">
          <Link className="btn primary" to="/">
            Back to Host Year <IconArrowRight size={15} />
          </Link>
          <Link className="btn secondary" to="/history">
            Tournament History
          </Link>
        </div>
      }
    />
  )
}
