import { Link } from 'react-router-dom'
import { Photo } from '../../components/public/Photo'
import { photoNotes } from '../../lib/photos'
import { Band, More, PageTop } from '../../components/public/kit'
import { useSiteMode } from '../../contexts/SiteModeContext'

const picture = photoNotes.find((note) => note.pick === 1)

export function NotFoundPage() {
  const { siteMode } = useSiteMode()
  const seasonal = siteMode.navItems.find(({ to }) => to !== '/' && to !== '/history')
  return (
    <>
    <PageTop
      title="Page not found"
      lead="The link may be old, or the page may have moved."
      actions={<><Link className="fd-btn" to="/">Go to the home page</Link><More to="/history">History</More>{seasonal && <More to={seasonal.to}>{seasonal.label}</More>}</>}
    />
    {picture && <Band tone="night"><Photo url={picture.url} ratio="3 / 2" sizes="(min-width: 900px) 60rem, 92vw" credit={picture.credit} /></Band>}
    </>
  )
}
