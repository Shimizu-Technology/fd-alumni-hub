import { Link } from 'react-router-dom'
import { More, PageTop } from '../../components/public/kit'
import { useSiteMode } from '../../contexts/SiteModeContext'

export function NotFoundPage() {
  const { siteMode } = useSiteMode()
  const seasonal = siteMode.navItems.find(({ to }) => to !== '/' && to !== '/history')
  return (
    <PageTop
      title="Page not found"
      lead="The link may be old, or the page may have moved."
      actions={<><Link className="fd-btn" to="/">Go to the home page</Link><More to="/history">History</More>{seasonal && <More to={seasonal.to}>{seasonal.label}</More>}</>}
    />
  )
}
