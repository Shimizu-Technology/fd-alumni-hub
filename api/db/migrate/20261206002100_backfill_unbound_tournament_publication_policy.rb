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
    mark_inferred_champions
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

  private

  def mark_inferred_champions
    fingerprints = INFERRED_ARCHIVE_SLUGS.flat_map do |source, slugs|
      slugs.map { |slug| "(#{connection.quote(slug)}, #{connection.quote(source)})" }
    end
    execute <<~SQL
      UPDATE tournament_champions c
      SET tournament_inferred_from_year = true
      FROM (VALUES #{fingerprints.join(", ")}) AS archive(slug, source)
      WHERE c.slug = archive.slug AND c.source = archive.source
        AND NOT c.tournament_inferred_from_year
        AND EXISTS (SELECT 1 FROM tournaments t WHERE t.id = c.tournament_id AND t.year = c.year)
        AND NOT EXISTS (
          SELECT 1 FROM audit_events a WHERE a.record_type = 'TournamentChampion' AND a.record_id = c.id::text
            AND a.before_json @> '{"tournament_inferred_from_year":true}'
            AND a.after_json @> '{"tournament_inferred_from_year":false}'
        )
    SQL
  end
end
