import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { LiveScoreboardStrip } from '../../components/LiveScoreboardStrip'
import { SeasonHero } from '../../components/SeasonHero'
import { LoadingState, PageHeader, Panel, SectionUnavailable } from '../../components/ui'
import { api } from '../../lib/api'
import { formatGuamDateTime } from '../../lib/datetime'
import { useAsync } from '../../lib/hooks'
import {
  sectionLabels,
  siteModes,
  type SiteMode,
  type SiteModeAdmin,
  type SiteModeName,
  type SiteModePreview,
  type SiteModeSettings,
  type SiteSection,
} from '../../lib/siteMode'
import { headerLinks, quickLinks } from '../../lib/siteNav'

const modeDescriptions: Record<SiteModeName, string> = {
  fundraising: 'Highlights the host class, fundraising progress, and upcoming events.',
  schedule_ready: 'Shows the published schedule, teams, and ticket links.',
  tournament_live: 'Brings tonight’s guide, live games, and standings to the homepage.',
  tournament_recap: 'Features tournament results, season coverage, and the host class handoff.',
}

function draftFrom({ current, siteMode, campaigns }: SiteModeAdmin): SiteModeSettings {
  return {
    mode: current?.mode ?? siteMode.mode,
    tournamentId: current ? current.tournamentId : siteMode.tournament?.id ?? null,
    hostCampaignId: current ? current.hostCampaignId : campaigns.find((campaign) => campaign.slug === siteMode.hostCampaign?.slug)?.id ?? null,
    sectionOverrides: current?.sectionOverrides ?? {},
    publishSchedule: false,
    recapHeadline: current?.recapHeadline ?? '',
    recapSummary: current?.recapSummary ?? '',
    handoffBannerEnabled: current?.handoffBannerEnabled ?? false,
  }
}

function normalizeDraft(settings: SiteModeSettings): string {
  const sectionOverrides = Object.entries(settings.sectionOverrides || {})
    .filter(([, value]) => value === 'show' || value === 'hide')
    .sort(([a], [b]) => a.localeCompare(b))
  return JSON.stringify({
    mode: settings.mode,
    tournamentId: settings.tournamentId || null,
    hostCampaignId: settings.hostCampaignId || null,
    sectionOverrides,
    publishSchedule: Boolean(settings.publishSchedule),
    recapHeadline: (settings.recapHeadline || '').trim(),
    recapSummary: (settings.recapSummary || '').trim(),
    handoffBannerEnabled: Boolean(settings.handoffBannerEnabled),
  })
}

export function AdminSiteModePage() {
  const [params] = useSearchParams()
  const { data, error, reload } = useAsync(api.adminSiteMode)
  if (!data) return error ? <SectionUnavailable title="Site Mode is unavailable" description={error} onRetry={reload} /> : <LoadingState label="Loading Site Mode" />
  const baseline = draftFrom(data)
  const initial: SiteModeSettings = { ...baseline, sectionOverrides: { ...baseline.sectionOverrides } }
  const tournament = data.tournaments.find((entry) => entry.id === params.get('tournamentId'))
  const hostCampaign = data.campaigns.find((entry) => entry.id === params.get('hostCampaignId'))
  if (data.current?.mode !== 'tournament_recap' || data.current.tournamentId !== tournament?.id) {
    if (params.get('mode') === 'tournament_recap' && tournament) {
      Object.assign(initial, { mode: 'tournament_recap', tournamentId: tournament.id, recapHeadline: '', recapSummary: '', sectionOverrides: {} })
    }
  }
  if (data.current?.mode !== 'fundraising' || data.current.hostCampaignId !== hostCampaign?.id) {
    if (params.get('mode') === 'fundraising' && hostCampaign) {
      Object.assign(initial, { mode: 'fundraising', hostCampaignId: hostCampaign.id, sectionOverrides: {} })
    }
  }
  return (
    <SiteModeEditor
      key={`${data.current?.id || 'initial'}:${params.toString()}`}
      baseline={baseline}
      initial={initial}
      configuration={data}
      reload={reload}
    />
  )
}

function SiteModeHomePreview({ previewSiteMode }: { previewSiteMode: SiteMode }) {
  const { mode, hostCampaign, tournament, recap, sections } = previewSiteMode
  const enabledSections = (Object.keys(sectionLabels) as SiteSection[]).filter((key) => sections[key])
  const hostLabel = hostCampaign?.hostClass?.displayName || hostCampaign?.title || 'Host Class'

  return (
    <div className="season-preview-home">
      {mode === 'fundraising' && sections.fundraisers ? (
        <>
          <div className="panel season-preview-card">
            <p className="eyebrow">{hostLabel} · {tournament ? `${tournament.year} Host Year` : 'Host Year'}</p>
            <h3>{hostCampaign?.title || 'Host Year Campaign'}</h3>
            {hostCampaign?.tagline && <p className="muted" style={{ margin: '0.25rem 0 0' }}>{hostCampaign.tagline}</p>}
            <div className="season-preview-meter-placeholder">
              <strong>Fundraising goal meter</strong>
              <span className="muted">Displays live campaign totals when the public meter is enabled.</span>
            </div>
          </div>
        </>
      ) : mode === 'fundraising' ? (
        <SeasonHero siteMode={previewSiteMode} />
      ) : null}

      {mode === 'schedule_ready' && (
        <>
          <SeasonHero siteMode={previewSiteMode} />
          {sections.schedule && (
            <div className="panel season-preview-card">
              <div className="section-heading">
                <h3>Upcoming tip-offs</h3>
                <span className="muted">Full schedule →</span>
              </div>
              <p className="muted" style={{ margin: 0 }}>
                {tournament
                  ? `${tournament.year} ${tournament.name} matchups, venues, and ticket links appear here.`
                  : 'Scheduled games and tip-off times appear here once a season is published.'}
              </p>
            </div>
          )}
          {sections.fundraisers && hostCampaign && (
            <div className="panel season-preview-card">
              <div className="season-preview-handoff" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
                <strong>{hostLabel}</strong>
                <span className="muted">Explore fundraisers →</span>
              </div>
            </div>
          )}
        </>
      )}

      {mode === 'tournament_live' && (
        <>
          <LiveScoreboardStrip games={[]} showEmpty />
          {sections.tonight && (
            <div className="panel home-tonight-panel season-preview-card">
              <div className="section-heading">
                <h3>Tonight at The Jungle</h3>
                <span className="muted">Tonight’s guide →</span>
              </div>
              <div className="home-today-note">
                <div className="home-today-note-grid">
                  <div><span>Host class</span><strong>{hostLabel}</strong></div>
                  <div><span>Food / menu</span><strong>Tonight’s concession specials</strong></div>
                </div>
                <p className="muted" style={{ margin: 0 }}>Live tip-offs, tonight’s menu, and active alerts render at the top of the home feed.</p>
              </div>
            </div>
          )}
        </>
      )}

      {mode === 'tournament_recap' && (
        <>
          <SeasonHero siteMode={previewSiteMode} />
          {sections.recap && (
            <div className="panel season-preview-card">
              <div className="section-heading">
                <h3>Champions &amp; Season Recap</h3>
                <span className="muted">History →</span>
              </div>
              <p className="muted" style={{ margin: 0 }}>
                {recap.summary?.trim() || (tournament
                  ? `${tournament.year} division champions, final scores, and tournament coverage.`
                  : 'Division champions and season highlights appear here. Completed-season alerts stay hidden in Recap mode.')}
              </p>
            </div>
          )}
          {sections.fundraisers && recap.handoffBannerEnabled && (
            <div className="panel season-preview-card">
              <div className="season-preview-handoff" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
                <strong>Incoming host class: {hostLabel}</strong>
                <span className="muted">Meet the host class →</span>
              </div>
            </div>
          )}
        </>
      )}

      {enabledSections.length > 0 && (
        <div className="season-preview-sections" aria-label="Visible homepage sections">
          {enabledSections.map((key) => (
            <span key={key} className="pill">{sectionLabels[key]}</span>
          ))}
        </div>
      )}
    </div>
  )
}

function SiteModeEditor({
  configuration,
  baseline,
  initial,
  reload,
}: {
  configuration: SiteModeAdmin
  baseline: SiteModeSettings
  initial: SiteModeSettings
  reload: () => Promise<void>
}) {
  const { siteMode, tournaments, campaigns, actions, history, suggestedMode } = configuration
  const [draft, setDraft] = useState(initial)
  const [preview, setPreview] = useState<SiteModePreview | null>(null)
  const [phone, setPhone] = useState(true)
  const [error, setError] = useState('')
  const [previewError, setPreviewError] = useState('')
  const [busy, setBusy] = useState(false)
  const season = tournaments.find((entry) => entry.id === draft.tournamentId)
  const baselineKey = useMemo(() => normalizeDraft(baseline), [baseline])
  const hasChanges = useMemo(
    () => !configuration.current || normalizeDraft(draft) !== baselineKey,
    [configuration.current, draft, baselineKey],
  )
  const canPublish = actions.includes('publish')

  useEffect(() => {
    const request = new AbortController()
    setPreview(null)
    setPreviewError('')
    const timer = window.setTimeout(() => {
      api.previewSiteMode(draft, request.signal).then((result) => {
        if (!request.signal.aborted) setPreview(result)
      }).catch((err: unknown) => {
        if (!request.signal.aborted) setPreviewError(err instanceof Error ? err.message : 'Could not load the preview.')
      })
    }, 180)
    return () => {
      window.clearTimeout(timer)
      request.abort()
    }
  }, [draft])

  function update(change: Partial<SiteModeSettings>) {
    setDraft((previous) => ({ ...previous, ...change }))
  }

  async function save(operation: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await operation()
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the site mode.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page-stack">
      <PageHeader title="Site Mode" description="Choose which season content visitors see on the homepage." />
      <Panel className="admin-live-banner">
        <div className="row-actions"><span className="admin-live-badge">Live</span><strong>{siteModes[siteMode.mode]}</strong></div>
        <p>{siteMode.tournament?.year || 'No selected season'} · {siteMode.hostCampaign?.hostClass?.displayName || siteMode.hostCampaign?.title || 'No active host class'}</p>
        <small className="muted">{siteMode.publishedAt
          ? `Version ${siteMode.versionNumber} · ${formatGuamDateTime(siteMode.publishedAt)}${siteMode.publishedByName ? ` · ${siteMode.publishedByName}` : ''}`
          : 'The site is using its default mode.'}</small>
      </Panel>

      <Panel>
        <fieldset disabled={busy} className="season-editor">
          <legend>Choose a mode</legend>
          <div className="admin-choice-grid" role="group" aria-label="Seasonal mode">
            {(Object.entries(siteModes) as [SiteModeName, string][]).map(([value, label]) => (
              <button className="admin-choice-card" type="button" key={value} aria-pressed={value === draft.mode} onClick={() => update({ mode: value })}>
                <strong>{label}</strong>
                <span>{modeDescriptions[value]}</span>
                {value === suggestedMode && <small className="season-suggestion">Suggested</small>}
              </button>
            ))}
          </div>
          <div className="season-fields">
            <label>Season<select value={draft.tournamentId ?? ''} onChange={(event) => update({ tournamentId: event.target.value || null, publishSchedule: false })}>
              <option value="">No season</option>
              {tournaments.map((entry) => <option value={entry.id} key={entry.id}>{entry.year} · {entry.name} · {entry.gameCount} games{entry.schedulePublished ? '' : ' · draft'}</option>)}
            </select></label>
            <label>Host class<select value={draft.hostCampaignId ?? ''} onChange={(event) => update({ hostCampaignId: event.target.value || null })}>
              <option value="">No host campaign</option>
              {campaigns.map((entry) => <option value={entry.id} key={entry.id}>{entry.hostClass || entry.title} · {entry.status}</option>)}
            </select></label>
          </div>
          {season && !season.schedulePublished && <label className="season-check"><input type="checkbox" checked={draft.publishSchedule} onChange={(event) => update({ publishSchedule: event.target.checked })} />Publish schedule with this update</label>}
          {draft.mode === 'tournament_recap' && (
            <>
              <label>Recap headline<input value={draft.recapHeadline} onChange={(event) => update({ recapHeadline: event.target.value })} /></label>
              <label>Recap summary<textarea value={draft.recapSummary} onChange={(event) => update({ recapSummary: event.target.value })} /></label>
              <label className="season-check"><input type="checkbox" checked={draft.handoffBannerEnabled} onChange={(event) => update({ handoffBannerEnabled: event.target.checked })} />Show incoming class handoff banner</label>
            </>
          )}
          <details>
            <summary>Customize sections</summary>
            <div className="season-fields">
              {(Object.entries(sectionLabels) as [SiteSection, string][]).map(([section, label]) => (
                <label key={section}>{label}
                  <select value={draft.sectionOverrides[section] || 'auto'} onChange={(event) => update({ sectionOverrides: { ...draft.sectionOverrides, [section]: event.target.value } })}>
                    <option value="auto">Automatic</option><option value="show">Show</option><option value="hide">Hide</option>
                  </select>
                </label>
              ))}
            </div>
          </details>
        </fieldset>
      </Panel>

      <Panel>
        <div className="section-heading">
          <div>
            <h2>Homepage layout preview</h2>
            <p className="muted" style={{ margin: '0.2rem 0 0' }}>Matches how visitors see the homepage and navigation for this mode.</p>
          </div>
          <div className="section-actions">
            <a className="btn secondary small" href="/" target="_blank" rel="noreferrer">Open live site ↗</a>
            <button type="button" className={`btn small ${phone ? 'primary' : 'secondary'}`} aria-pressed={phone} onClick={() => setPhone(true)}>Phone (390px)</button>
            <button type="button" className={`btn small ${phone ? 'secondary' : 'primary'}`} aria-pressed={!phone} onClick={() => setPhone(false)}>Desktop</button>
          </div>
        </div>
        {previewError && <p role="alert">{previewError}</p>}
        {!preview && !previewError && <p role="status">Updating preview…</p>}
        {preview && (
          <>
            <div className={`season-preview${phone ? ' season-preview-phone' : ''}`} inert>
              <nav aria-label="Preview navigation">
                {(phone ? [...quickLinks(preview.previewSiteMode), { label: 'Menu' }] : headerLinks(preview.previewSiteMode)).map(({ label }) => <span key={label}>{label}</span>)}
              </nav>
              <SiteModeHomePreview previewSiteMode={preview.previewSiteMode} />
            </div>
            {preview.warnings.length > 0 && (
              <div className="season-warnings" role="status" aria-label="Readiness warnings">
                <h3>Before you publish</h3>
                <ul>{preview.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
              </div>
            )}
            <h3>What will change</h3>
            {preview.changes.appearing.length === 0 && preview.changes.disappearing.length === 0
              ? <p>Section visibility stays the same.</p>
              : <ul>
                  {preview.changes.appearing.map((section) => <li key={section}>Show {sectionLabels[section]}</li>)}
                  {preview.changes.disappearing.map((section) => <li key={section}>Hide {sectionLabels[section]}</li>)}
                </ul>}
          </>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="row-actions season-publish-bar">
          <button
            type="button"
            className="btn primary"
            disabled={busy || !preview || !canPublish || !hasChanges}
            onClick={() => void save(() => api.publishSiteMode(draft))}
          >
            Publish change
          </button>
          {canPublish && !hasChanges && <span className="muted">No changes to publish.</span>}
        </div>
      </Panel>

      <Panel>
        <h2>Recent publications</h2>
        {history.length === 0 && <p>No publications yet.</p>}
        <ul className="compact-list season-team-list">
          {history.map((entry) => {
            const isCurrent = entry.id === configuration.current?.id
            return (
              <li className="compact-row" key={entry.id}>
                <strong>v{entry.versionNumber} · {siteModes[entry.mode]}</strong>
                <span>{formatGuamDateTime(entry.publishedAt)}{entry.publishedByName && ` · ${entry.publishedByName}`}</span>
                {isCurrent ? (
                  <span className="admin-live-badge">Current</span>
                ) : (
                  <button
                    type="button"
                    className="btn secondary small"
                    aria-label={`Restore version ${entry.versionNumber}`}
                    disabled={busy || !actions.includes('restore')}
                    onClick={() => void save(() => api.restoreSiteMode(entry.id))}
                  >
                    Restore
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      </Panel>
    </div>
  )
}
