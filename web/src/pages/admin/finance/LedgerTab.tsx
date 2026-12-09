import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { api } from '../../../lib/api'
import { formatGuamDate } from '../../../lib/datetime'
import { mutationErrorMessage } from '../../../lib/errors'
import { RECEIPT_UPLOAD_ACCEPT, uploadCampaignReceipt } from '../../../lib/uploads'
import type { AdminHostCampaign, LedgerEntryRecord } from '../../../lib/types'
import { EmptyState, ErrorState, Field, LoadingState, Panel, StatusBadge } from '../../../components/ui'
import { formatUsd, useAccessibleModal } from './financeFields'

function formatLedgerDate(value?: string | null) {
  if (!value) return '—'
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return formatGuamDate(`${value}T12:00:00+10:00`)
  }
  return Number.isFinite(Date.parse(value)) ? formatGuamDate(value) : value
}

export function LedgerTab({
  campaign,
  entries,
  loading,
  ledgerError,
  onRetryLedger,
  canWrite,
  entryTypeFilter,
  includeVoided,
  onEntryTypeFilter,
  onIncludeVoided,
  onOpenReceipt,
  receiptLoadingId,
  onSaved,
}: {
  campaign: AdminHostCampaign
  entries: LedgerEntryRecord[]
  loading: boolean
  ledgerError: string | null
  onRetryLedger: () => Promise<void>
  canWrite: boolean
  entryTypeFilter: string
  includeVoided: boolean
  onEntryTypeFilter: (value: string) => void
  onIncludeVoided: (value: boolean) => void
  onOpenReceipt?: (entryId: string) => Promise<void>
  receiptLoadingId: string | null
  onSaved: () => Promise<void>
}) {
  const [attachingEntryId, setAttachingEntryId] = useState<string | null>(null)
  const [voidingEntry, setVoidingEntry] = useState<LedgerEntryRecord | null>(null)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const ledgerHeadingRef = useRef<HTMLHeadingElement | null>(null)

  const handleAttachReceiptToExisting = async (entryId: string, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setAttachingEntryId(entryId)
    setError('')
    setMessage('')
    try {
      const token = await uploadCampaignReceipt({ file, campaignSlug: campaign.slug })
      await api.campaignUpdateLedgerEntry(campaign.slug, entryId, { receiptUploadToken: token })
      setMessage('Receipt attached.')
      await onSaved()
    } catch (err) {
      setError(mutationErrorMessage(err, 'Unable to attach receipt'))
    } finally {
      setAttachingEntryId(null)
    }
  }

  return (
    <div className="page-stack">
      {voidingEntry && (
        <VoidEntryModal
          campaignSlug={campaign.slug}
          entry={voidingEntry}
          onClose={() => setVoidingEntry(null)}
          onVoided={async () => {
            const targetId = voidingEntry.id
            setVoidingEntry((prev) => (prev?.id === targetId ? null : prev))
            setError('')
            setMessage('Ledger entry voided and logged in audit trail.')
            await onSaved()
            if (!includeVoided) {
              window.setTimeout(() => ledgerHeadingRef.current?.focus({ preventScroll: true }), 0)
            }
          }}
        />
      )}

      <Panel>
        <div className="section-heading">
          <h2 ref={ledgerHeadingRef} tabIndex={-1}>Ledger entries ({entries.length})</h2>
          <div className="row-actions" style={{ flexWrap: 'wrap' }}>
            <select aria-label="Filter by entry type" value={entryTypeFilter} onChange={(e) => onEntryTypeFilter(e.target.value)}>
              <option value="">All types</option>
              <option value="income">Income only</option>
              <option value="expense">Expense only</option>
            </select>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.9rem' }}>
              <input type="checkbox" checked={includeVoided} onChange={(e) => onIncludeVoided(e.target.checked)} />
              <span>Show voided</span>
            </label>
          </div>
        </div>

        {message && <p role="status" style={{ margin: '0.6rem 0' }}>{message}</p>}
        {error && <p className="form-error" role="alert" style={{ margin: '0.6rem 0' }}>{error}</p>}
        {canWrite && entries.length > 0 && (
          <p className="muted" style={{ margin: '0.25rem 0 0.65rem', fontSize: '0.88rem' }}>
            Made a typo? Open a row’s actions menu to void it with a short note and re-enter the entry so the board audit trail stays intact.
          </p>
        )}

        {ledgerError ? (
          <ErrorState message={ledgerError} onRetry={onRetryLedger} />
        ) : loading ? (
          <LoadingState label="Loading ledger entries" />
        ) : entries.length === 0 ? (
          <EmptyState title="No ledger entries yet" description="Record your first fundraiser payout, sponsorship, or expense above." />
        ) : (
          <table className="admin-finance-table ledger-table" aria-label="Ledger entries">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Entry</th>
                <th scope="col">Status</th>
                <th scope="col" className="ledger-amount-col">Amount</th>
                <th scope="col" className="ledger-actions-col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const formattedDate = formatLedgerDate(entry.entryDate)
                const signedAmount = `${entry.entryType === 'income' ? '+' : '−'}${formatUsd(entry.amountCents)}`
                const metaParts = [
                  entry.source.replace(/_/g, ' '),
                  entry.paymentMethod.replace(/_/g, ' '),
                  entry.budgetLineCategory,
                  entry.campaignEventTitle,
                  entry.pledgeDonorName ? `Pledge: ${entry.pledgeDonorName}` : null,
                ].filter(Boolean)

                return (
                  <tr key={entry.id} className={entry.voided ? 'ledger-row ledger-row--voided' : 'ledger-row'}>
                    <td className="ledger-date-cell">
                      <span className="admin-finance-cell-label">Date</span>
                      <time dateTime={entry.entryDate}>{formattedDate}</time>
                    </td>
                    <th scope="row" className="ledger-entry-cell">
                      <strong className="ledger-counterparty">{entry.counterparty}</strong>
                      <small className="ledger-meta">{metaParts.join(' · ')}</small>
                      {entry.description && <p className="ledger-notes">{entry.description}</p>}
                      {entry.voided && entry.voidReason && (
                        <p className="form-error ledger-void-note">
                          Voided: {entry.voidReason} ({entry.voidedByName || 'Officer'})
                        </p>
                      )}
                    </th>
                    <td className="ledger-status-cell">
                      <span className="admin-finance-cell-label">Status</span>
                      <div className="ledger-badges">
                        {entry.voided && <span className="status-badge status-cancelled">voided</span>}
                        {entry.reimbursementStatus !== 'not_applicable' && (
                          <StatusBadge status={entry.reimbursementStatus} />
                        )}
                        <span className={`pill ledger-receipt-pill${entry.hasReceipt ? ' ledger-receipt-pill--attached' : ''}`}>
                          {entry.hasReceipt ? 'Receipt on file' : 'No receipt'}
                        </span>
                      </div>
                    </td>
                    <td className={`ledger-amount-cell ledger-amount-cell--${entry.entryType}${entry.voided ? ' ledger-amount-cell--voided' : ''}`}>
                      <span className="admin-finance-cell-label">Amount</span>
                      <span className="ledger-amount-value">{signedAmount}</span>
                    </td>
                    <td className="ledger-actions-cell">
                      <div className="row-actions ledger-row-actions">
                        {entry.hasReceipt ? (
                          onOpenReceipt && (
                            <button
                              type="button"
                              className="btn secondary small"
                              disabled={receiptLoadingId === entry.id}
                              onClick={() => void onOpenReceipt(entry.id)}
                            >
                              {receiptLoadingId === entry.id ? 'Opening…' : 'View receipt'}
                            </button>
                          )
                        ) : (
                          canWrite && !entry.voided && (
                            <label className="btn secondary small file-upload-btn">
                              <span>{attachingEntryId === entry.id ? 'Uploading…' : 'Add receipt'}</span>
                              <input
                                className="sr-only"
                                type="file"
                                accept={RECEIPT_UPLOAD_ACCEPT}
                                onChange={(e) => void handleAttachReceiptToExisting(entry.id, e)}
                                disabled={attachingEntryId === entry.id}
                              />
                            </label>
                          )
                        )}
                        {canWrite && !entry.voided && (
                          <LedgerRowMenu
                            entry={entry}
                            open={openMenuId === entry.id}
                            onToggle={() => setOpenMenuId((prev) => (prev === entry.id ? null : entry.id))}
                            onClose={() => setOpenMenuId((prev) => (prev === entry.id ? null : prev))}
                            onVoid={() => {
                              setOpenMenuId(null)
                              setError('')
                              setMessage('')
                              setVoidingEntry(entry)
                            }}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  )
}

function LedgerRowMenu({
  entry,
  open,
  onToggle,
  onClose,
  onVoid,
}: {
  entry: LedgerEntryRecord
  open: boolean
  onToggle: () => void
  onClose: () => void
  onVoid: () => void
}) {
  const menuId = useId()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return

    const firstItem = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')
    firstItem?.focus({ preventScroll: true })

    const handlePointerDown = (event: MouseEvent | PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onCloseRef.current()
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        triggerRef.current?.focus({ preventScroll: true })
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') || [])
    if (!items.length) return
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      items[(currentIndex + 1) % items.length]?.focus()
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      items[(currentIndex - 1 + items.length) % items.length]?.focus()
    } else if (event.key === 'Home') {
      event.preventDefault()
      items[0]?.focus()
    } else if (event.key === 'End') {
      event.preventDefault()
      items[items.length - 1]?.focus()
    } else if (event.key === 'Tab') {
      onClose()
    }
  }

  return (
    <div ref={containerRef} className="ledger-row-menu">
      <button
        ref={triggerRef}
        type="button"
        className="btn secondary small ledger-row-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`More actions for ${entry.counterparty}`}
        onClick={onToggle}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          className="ledger-row-menu-popover"
          aria-label={`Actions for ${entry.counterparty}`}
          onKeyDown={handleMenuKeyDown}
        >
          <button
            type="button"
            role="menuitem"
            className="ledger-row-menu-item ledger-row-menu-item--danger"
            onClick={() => {
              triggerRef.current?.focus({ preventScroll: true })
              onVoid()
            }}
          >
            Void entry
          </button>
        </div>
      )}
    </div>
  )
}

function VoidEntryModal({
  campaignSlug,
  entry,
  onClose,
  onVoided,
}: {
  campaignSlug: string
  entry: LedgerEntryRecord
  onClose: () => void
  onVoided: () => Promise<void>
}) {
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const panelRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useAccessibleModal(true, onClose, panelRef, inputRef)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!reason.trim()) return
    setSaving(true)
    setError('')
    try {
      await api.campaignVoidLedgerEntry(campaignSlug, entry.id, reason.trim())
      await onVoided()
    } catch (err) {
      setError(mutationErrorMessage(err, 'Unable to void ledger entry'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="finance-modal-backdrop" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div
        ref={panelRef}
        className="panel finance-modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={`Void ledger entry ${entry.id}`}
        tabIndex={-1}
      >
        <div className="section-heading">
          <h2>Void ledger entry #{entry.id}</h2>
          <button type="button" className="btn secondary small" onClick={onClose}>Cancel</button>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          Voiding preserves audit history instead of deleting: <strong>{entry.counterparty}</strong> · {formatUsd(entry.amountCents)} ({formatLedgerDate(entry.entryDate)}).
        </p>
        <form onSubmit={handleSubmit}>
          <Field label="Reason for void (required)">
            <input ref={inputRef} value={reason} onChange={(e) => setReason(e.target.value)} required placeholder="Duplicate entry / entered wrong amount" />
          </Field>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="row-actions" style={{ marginTop: '0.75rem' }}>
            <button type="button" className="btn secondary" onClick={onClose}>Keep entry</button>
            <button type="submit" className="btn primary" disabled={saving || !reason.trim()}>
              {saving ? 'Voiding…' : 'Confirm void'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
