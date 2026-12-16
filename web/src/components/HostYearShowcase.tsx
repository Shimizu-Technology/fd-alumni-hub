import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { formatGuamDate, formatGuamDateTime } from '../lib/datetime'
import { formatTournamentWindow, isTentativeDateText } from '../lib/games'
import { safeHttpsHref } from '../lib/urls'
import { useMotionOk } from '../hooks/useMotionOk'
import { HardwoodCourtMeter } from './HardwoodCourtMeter'
import { EmptyState } from './ui'
import { IconArrowRight, IconCalendar, IconExternal } from './Icons'
import { formatTicketPrice, isClosedFundraiser, ticketStateLabel } from './CampaignEventCard'
import { FundraiserList } from './FundraiserList'
import type { HafapassEventSummary, HostYearResponse } from '../lib/types'

type CountdownParts = {
  days: number
  hours: number
  minutes: number
  reached: boolean
}

function computeCountdown(targetIso?: string | null): CountdownParts | null {
  if (!targetIso) return null
  const targetMs = Date.parse(targetIso)
  if (!Number.isFinite(targetMs)) return null

  const diffMs = targetMs - Date.now()
  if (diffMs <= 0) return { days: 0, hours: 0, minutes: 0, reached: true }

  const totalMinutes = Math.floor(diffMs / 60_000)
  const days = Math.floor(totalMinutes / (60 * 24))
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60)
  const minutes = totalMinutes % 60
  return { days, hours, minutes, reached: false }
}

function UnmatchedHafapassCard({ event, stale }: { event: HafapassEventSummary; stale: boolean }) {
  const buyHref = safeHttpsHref(event.buyUrl)
  const priceLabel = !stale ? formatTicketPrice(event.minAllInPriceCents) : null
  const visibleState = !stale || event.ticketState === 'cancelled' ? event.ticketState : null

  return (
    <li className="fund-row fund-row--hafapass">
      <div className="fund-stamp" aria-hidden="true"><IconCalendar size={20} /></div>
      <div className="fund-body">
        <p className="fund-kind">
          <span>{event.isPass ? 'Tournament pass' : 'HåfaPass event'}</span>
          {visibleState && (
            <span className={`fund-status fund-status--${visibleState === 'on_sale' ? 'live' : visibleState === 'cancelled' || visibleState === 'sold_out' ? 'cancelled' : 'upcoming'}`}>
              {ticketStateLabel(visibleState)}
            </span>
          )}
          {priceLabel && <span className="fund-price">{priceLabel}</span>}
        </p>
        <h3 className="fund-title">{event.title}</h3>
        <p className="fund-meta">
          {event.startsAt ? formatGuamDateTime(event.startsAt) : 'Schedule on HåfaPass'}
          {event.venueName && ` · ${event.venueName}`}
        </p>
        {event.shortDescription && <p className="fund-line">{event.shortDescription}</p>}
        {stale && <p className="muted-note">{event.availabilityLabel || 'Check availability on HåfaPass'}</p>}
        {buyHref && (
          <div className="fund-actions">
            <a className="btn secondary small" href={buyHref} target="_blank" rel="noreferrer">
              {visibleState === 'sold_out' ? 'View on HåfaPass' : 'Buy on HåfaPass'} <IconExternal size={14} />
            </a>
          </div>
        )}
      </div>
    </li>
  )
}

export function HostYearShowcase({ data, afterHero }: { data: HostYearResponse; afterHero?: ReactNode }) {
  const motionOk = useMotionOk()
  const { campaign, posts, hafapass } = data
  const countdownTarget = campaign.countdownTargetAt
  const isTentativeDate = isTentativeDateText(campaign.countdownLabel) || isTentativeDateText(campaign.tournament?.name)
  const tentativeDateWindow = campaign.tournament?.startDate && campaign.tournament?.endDate
    ? formatTournamentWindow(campaign.tournament)
    : countdownTarget && Number.isFinite(Date.parse(countdownTarget))
      ? formatGuamDate(countdownTarget)
      : 'Dates TBA'
  const [countdown, setCountdown] = useState<CountdownParts | null>(() => (
    isTentativeDate ? null : computeCountdown(countdownTarget)
  ))

  useEffect(() => {
    if (isTentativeDate) {
      setCountdown(null)
      return undefined
    }
    const initial = computeCountdown(countdownTarget)
    setCountdown(initial)
    if (!countdownTarget || !initial || initial.reached) return undefined

    let timeoutId = 0
    const scheduleNext = () => {
      const targetMs = Date.parse(countdownTarget)
      if (!Number.isFinite(targetMs)) return
      const remainingMs = targetMs - Date.now()
      if (remainingMs <= 0) {
        setCountdown({ days: 0, hours: 0, minutes: 0, reached: true })
        return
      }
      const msToNextMinute = (remainingMs % 60_000) || 60_000
      timeoutId = window.setTimeout(() => {
        const next = computeCountdown(countdownTarget)
        setCountdown(next)
        if (next && !next.reached) scheduleNext()
      }, msToNextMinute + 50)
    }

    scheduleNext()
    return () => window.clearTimeout(timeoutId)
  }, [countdownTarget, isTentativeDate])

  const upcomingEvents = data.events.filter((event) => !isClosedFundraiser(event))
  const pastEvents = data.events.filter(isClosedFundraiser).reverse()
  const shownEventImages = new Set(
    data.events
      .map((event) => safeHttpsHref(event.imageUrl) || (event.status === 'completed' ? safeHttpsHref(event.recapPhotos?.[0]?.url) : null))
      .filter((href): href is string => Boolean(href)),
  )

  const donateHref = safeHttpsHref(campaign.donationUrl)
  const golfHref = safeHttpsHref(campaign.golfUrl)
  const allTicketsHref = safeHttpsHref(hafapass.allTicketsUrl)
  const heroImageHref = safeHttpsHref(campaign.heroImageUrl)

  type HeroAction = {
    key: string
    label: string
    href?: string
    to?: string
    external?: boolean
  }

  const primaryAction: HeroAction = donateHref
    ? { key: 'donate', label: 'Support & Donate', href: donateHref, external: true }
    : golfHref
      ? { key: 'golf', label: 'Alumni Golf', href: golfHref, external: true }
      : allTicketsHref
        ? { key: 'tickets', label: 'Tickets on HåfaPass', href: allTicketsHref, external: true }
        : { key: 'fundraisers', label: 'Upcoming fundraisers', href: '#upcoming-fundraisers' }

  const secondaryActions: HeroAction[] = [
    ...(primaryAction.key !== 'golf' && golfHref
      ? [{ key: 'golf', label: 'Alumni Golf', href: golfHref, external: true }]
      : []),
    ...(primaryAction.key !== 'tickets' && allTicketsHref
      ? [{ key: 'tickets', label: 'Tickets on HåfaPass', href: allTicketsHref, external: true }]
      : []),
    { key: 'sponsors', label: 'Sponsors', to: '/sponsors' },
  ]

  return (
    <div className="page-stack host-year-page hub-home">
      <div className={campaign.meter.enabled ? 'host-arena-hero-grid hub-opening' : 'host-arena-hero-single hub-opening'}>
        <section className={`hero-card public-hero-card host-hero-card ${motionOk ? 'hero-reveal' : ''}`}>
          <div className="hero-text">
            <h1 className="hub-display">{campaign.title}</h1>
            {campaign.tagline && <p className="host-hero-tagline">{campaign.tagline}</p>}
            {campaign.description && <p className="host-hero-description">{campaign.description}</p>}

            <div className="hero-actions host-hero-actions">
              {primaryAction.external ? (
                <a className="btn primary" href={primaryAction.href} target="_blank" rel="noreferrer">
                  {primaryAction.label} <IconExternal size={15} />
                </a>
              ) : (
                <a className="btn primary" href={primaryAction.href}>
                  {primaryAction.label} <IconArrowRight size={15} />
                </a>
              )}
              <div className="host-hero-secondary-links">
                {secondaryActions.map((action) =>
                  action.to ? (
                    <Link key={action.key} className="host-hero-link" to={action.to}>
                      {action.label} <IconArrowRight size={14} />
                    </Link>
                  ) : (
                    <a key={action.key} className="host-hero-link" href={action.href} target="_blank" rel="noreferrer">
                      {action.label} <IconExternal size={13} />
                    </a>
                  ),
                )}
              </div>
            </div>
          </div>

          <div className="hero-panel host-countdown-panel">
            {heroImageHref && !afterHero && (
              <img className="host-hero-thumb" src={heroImageHref} alt="" />
            )}
            <span>{campaign.countdownLabel || 'Countdown to tip-off'}</span>
            {isTentativeDate ? (
              <strong className="host-countdown-window">{tentativeDateWindow}</strong>
            ) : countdown ? (
              countdown.reached ? (
                <strong>Tournament time!</strong>
              ) : (
                <div
                  className="host-countdown-grid"
                  role="group"
                  aria-label={`Countdown: ${countdown.days} days, ${countdown.hours} hours, ${countdown.minutes} minutes`}
                >
                  <div><strong>{countdown.days}</strong><small>Days</small></div>
                  <div><strong>{countdown.hours}</strong><small>Hours</small></div>
                  <div><strong>{countdown.minutes}</strong><small>Min</small></div>
                </div>
              )
            ) : (
              <strong>Dates TBA</strong>
            )}
          </div>
        </section>

        {campaign.meter.enabled && <HardwoodCourtMeter key={campaign.id} meter={campaign.meter} />}
      </div>

      {afterHero}

      <section id="upcoming-fundraisers" className="host-section hub-section hub-section--rafter" aria-labelledby="upcoming-fundraisers-heading">
        <div className="section-heading">
          <h2 id="upcoming-fundraisers-heading">Upcoming fundraisers &amp; events</h2>
          <span>{upcomingEvents.length} scheduled</span>
        </div>

        {upcomingEvents.length === 0 ? (
          <EmptyState
            title="Next fundraiser dates coming soon"
            description="Check back soon for upcoming host nights and golf registration."
          />
        ) : (
          <FundraiserList events={upcomingEvents} />
        )}
      </section>

      {pastEvents.length > 0 && (
        <section className="host-section hub-section" aria-labelledby="past-fundraisers-heading">
          <div className="section-heading">
            <h2 id="past-fundraisers-heading">Completed &amp; past fundraisers</h2>
          </div>
          <FundraiserList events={pastEvents} variant="past" />
        </section>
      )}

      {(campaign.donationInstructions || donateHref) && (
        <section className="host-section hub-section host-donate-panel" aria-labelledby="donate-heading">
          <div className="section-heading"><h2 id="donate-heading">Ways to donate &amp; sponsor</h2></div>
          <div className="hub-donate-body">
            {campaign.donationInstructions && <p className="fundraiser-copy">{campaign.donationInstructions}</p>}
            <div className="hero-actions">
              {donateHref && <a className="btn primary small" href={donateHref} target="_blank" rel="noreferrer">Give online <IconExternal size={14} /></a>}
              <Link className="btn secondary small" to="/sponsors">Explore sponsorship <IconArrowRight size={14} /></Link>
            </div>
          </div>
        </section>
      )}

      {hafapass.events.length > 0 && (
        <section className="host-section hub-section" aria-labelledby="hafapass-more-heading">
          <div className="section-heading">
            <h2 id="hafapass-more-heading">More tickets on HåfaPass</h2>
            {hafapass.stale && <span className="muted-note">Check availability on HåfaPass</span>}
          </div>
          <ol className="fund-list">
            {hafapass.events.map((event) => (
              <UnmatchedHafapassCard key={event.id} event={event} stale={hafapass.stale} />
            ))}
          </ol>
        </section>
      )}

      {posts.length > 0 && (
        <section className="host-section hub-section" aria-labelledby="class-updates-heading">
          <div className="section-heading">
            <h2 id="class-updates-heading">Class updates &amp; recaps</h2>
            <span>{posts.length === 1 ? '1 post' : `${posts.length} posts`}</span>
          </div>
          <div className="host-posts-list">
            {posts.map((post) => {
              const postImageHref = safeHttpsHref(post.imageUrl)
              const showPostImage = Boolean(postImageHref && !shownEventImages.has(postImageHref))
              return (
                <article key={post.id} className="host-post-card">
                  <div className="host-post-head">
                    <p className="fund-kind">
                      {post.pinned && <span className="fund-status fund-status--live">Pinned</span>}
                      <span>
                        {post.publishedAt ? formatGuamDateTime(post.publishedAt) : ''}
                        {post.authorName ? ` · ${post.authorName}` : ''}
                      </span>
                    </p>
                    <h3>{post.title}</h3>
                  </div>
                  {showPostImage && postImageHref && (
                    <div className="host-post-media">
                      <img src={postImageHref} alt="" loading="lazy" />
                    </div>
                  )}
                  <div className="host-post-body">
                    {post.body.split(/\n{2,}/).map((paragraph, index) => (
                      <p key={index}>{paragraph}</p>
                    ))}
                  </div>
                </article>
              )
            })}
          </div>
        </section>
      )}

    </div>
  )
}
