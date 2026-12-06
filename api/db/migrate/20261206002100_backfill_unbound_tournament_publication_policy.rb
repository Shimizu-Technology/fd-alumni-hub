class BackfillUnboundTournamentPublicationPolicy < ActiveRecord::Migration[8.1]
  # Fingerprints of the bundled year-only archive at the rollout.
  INFERRED_ARCHIVE_SLUGS = {
    "FD alumni champions graphic" => %w[
      1985 1986 1987-spring 1987-summer 1987-fall 1988 1989 1991
      1992 1993 1994 1995 1996 1997 1998 1999
      2000 2001 2002 2003 2004 2005 2006 2007
      2009 2010 2011 2020
    ],
    "FD alumni champions graphic / PostGuam / PNC" => %w[
      2008
    ],
    "FD alumni champions graphic / GSPN" => %w[
      2012 2013 2014 2015 2017 2018-maroon 2019-maroon 2021
    ],
    "FD alumni champions graphic / KUAM" => %w[
      2016
    ],
    "GSPN" => %w[
      2018-gold 2019-gold 2022-gold 2023-gold 2026-maroon 2026-gold 2026-platinum
    ],
    "GSPN / WhatsApp confirmation" => %w[
      2022-maroon 2023-maroon 2024-maroon
    ],
    "Tournament archive" => %w[
      2024-gold
    ],
    "GuamPDN / WhatsApp confirmation" => %w[
      2025-maroon
    ]
  }.freeze

  def up
    execute "SET LOCAL lock_timeout = '2s'"
    execute "SET LOCAL statement_timeout = '30s'"
    # Serialize the eligibility scan with binding creation.
    execute "SELECT fd_audit_privacy_barrier(true)"
    mark_inferred_champions
    execute <<~SQL
      UPDATE tournaments t
      SET roster_publication_policy = 'legacy_public', roster_publication_policy_origin = 'backfill'
      WHERE t.roster_publication_policy_origin = 'default'
        AND t.roster_publication_policy = 'private'
        AND (t.schedule_published_at IS NOT NULL OR t.status = 'completed')
        AND NOT EXISTS (SELECT 1 FROM hafapass_tournament_bindings b WHERE b.tournament_id = t.id)
    SQL
  end

  def down
    # Keep archive provenance on a data-only rollback so the audit guard stays active.
    execute "SET LOCAL lock_timeout = '2s'"
    execute "SET LOCAL statement_timeout = '30s'"
    execute "SELECT fd_audit_privacy_barrier(true)"
    execute <<~SQL
      UPDATE tournaments t
      SET roster_publication_policy = 'private', roster_publication_policy_origin = 'default'
      WHERE t.roster_publication_policy_origin = 'backfill'
        AND NOT EXISTS (SELECT 1 FROM hafapass_tournament_bindings b WHERE b.tournament_id = t.id)
    SQL
  end

  private

  def mark_inferred_champions
    INFERRED_ARCHIVE_SLUGS.each do |source, slugs|
      execute <<~SQL
        UPDATE tournament_champions c
        SET tournament_inferred_from_year = true
        WHERE c.source = #{connection.quote(source)}
          AND c.slug IN (#{slugs.map { |slug| connection.quote(slug) }.join(", ")})
          AND EXISTS (SELECT 1 FROM tournaments t WHERE t.id = c.tournament_id AND t.year = c.year)
      SQL
    end
  end
end
