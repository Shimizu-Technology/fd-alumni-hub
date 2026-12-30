class BackfillUnboundTournamentPublicationPolicy < ActiveRecord::Migration[8.1]
  INFERRED_ARCHIVE_SLUGS = Audit::ChampionProvenance::INFERRED_ARCHIVE_SLUGS

  def up
    execute "SET LOCAL lock_timeout = '2s'"
    execute "SET LOCAL statement_timeout = '30s'"
    Audit::ChampionProvenance.reconcile!(connection)
    execute <<~SQL
      UPDATE tournaments t
      SET roster_publication_policy = 'legacy_public', roster_publication_policy_origin = 'backfill'
      WHERE CASE WHEN t.roster_publication_policy_origin = 'default'
        AND t.roster_publication_policy = 'private'
        AND (t.schedule_published_at IS NOT NULL OR t.status = 'completed')
        THEN fd_audit_unbound_tournament(t.id) ELSE false END
    SQL
  end

  def down
    # Keep archive provenance on a data-only rollback so the audit guard stays active.
    execute "SET LOCAL lock_timeout = '2s'"
    execute "SET LOCAL statement_timeout = '30s'"
    execute <<~SQL
      UPDATE tournaments t
      SET roster_publication_policy = 'private', roster_publication_policy_origin = 'default'
      WHERE CASE WHEN t.roster_publication_policy_origin = 'backfill'
        THEN fd_audit_unbound_tournament(t.id) ELSE false END
    SQL
  end
end
