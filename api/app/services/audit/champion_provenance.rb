module Audit
  module ChampionProvenance
    ARCHIVE_LOCK_KEY = [ 214923, 9 ].freeze

    # Finite union of bundled year-only archive (slug, source) pairs shipped in
    # a55da11, 41c645e, and 6611a44 (50 current entries + 11 historical-only pairs).
    INFERRED_ARCHIVE_SLUGS = {
      "FD alumni champions graphic" => %w[
        1985 1986 1987-spring 1987-summer 1987-fall 1988 1989 1991
        1992 1993 1994 1995 1996 1997 1998 1999
        2000 2001 2002 2003 2004 2005 2006 2007
        2008 2009 2010 2011 2012 2013 2016 2020
      ],
      "FD alumni champions graphic / PostGuam / PNC" => %w[
        2008
      ],
      "FD alumni champions graphic / GSPN" => %w[
        2012 2013 2014 2015 2017 2018 2018-maroon 2019 2019-maroon 2021
      ],
      "FD alumni champions graphic / KUAM" => %w[
        2016
      ],
      "GSPN" => %w[
        2018-gold 2019-gold 2022-gold 2023-gold 2026-maroon 2026-gold 2026-platinum
      ],
      "GSPN / WhatsApp confirmation" => %w[
        2022 2022-maroon 2023-maroon 2024 2024-maroon
      ],
      "WhatsApp confirmation" => %w[
        2023
      ],
      "WhatsApp confirmation / GSPN" => %w[
        2024
      ],
      "Tournament archive" => %w[
        2024-gold
      ],
      "GuamPDN / WhatsApp confirmation" => %w[
        2025 2025-maroon
      ]
    }.freeze

    def self.fingerprints_values_sql
      INFERRED_ARCHIVE_SLUGS.flat_map do |source, slugs|
        quoted_source = "'#{source.gsub("'", "''")}'"
        slugs.map { |slug| "('#{slug.gsub("'", "''")}', #{quoted_source})" }
      end.join(", ")
    end

    def self.unconfirmed_bundled?(record, connection = ActiveRecord::Base.connection)
      return false unless record&.persisted?

      sql = ActiveRecord::Base.sanitize_sql_array([
        "SELECT COALESCE((SELECT fd_audit_unconfirmed_bundled_champion(to_jsonb(c)) FROM tournament_champions c WHERE c.id = ?), false)",
        record.id
      ])
      connection.select_value(sql) == true
    end

    def self.reconcile!(connection = ActiveRecord::Base.connection)
      ids = connection.transaction do
        connection.execute("SET LOCAL lock_timeout = '2s'")
        connection.execute("SET LOCAL statement_timeout = '30s'")
        connection.execute("SELECT pg_advisory_xact_lock(#{ARCHIVE_LOCK_KEY.first}, #{ARCHIVE_LOCK_KEY.last})")
        connection.select_values(<<~SQL)
          UPDATE tournament_champions c
          SET tournament_inferred_from_year = true
          WHERE NOT c.tournament_inferred_from_year
            AND fd_audit_unconfirmed_bundled_champion(to_jsonb(c))
          RETURNING c.id
        SQL
      end

      { reconciled: ids.size }
    end
  end
end
