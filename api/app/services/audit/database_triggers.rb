module Audit
  module DatabaseTriggers
    # Bump when changing trigger SQL. Kept in sync on deploy via db:prepare and db:migrate.
    TRIGGER_VERSION = 9

    RECORD_TYPES = {
      users: "User",
      permission_grants: "PermissionGrant",
      admin_whitelists: "AdminWhitelist",
      campaign_memberships: "CampaignMembership",
      campaign_invitations: "CampaignInvitation",
      host_campaigns: "HostCampaign",
      site_publications: "SitePublication",
      games: "Game",
      player_game_stats: "PlayerGameStat",
      score_correction_requests: "ScoreCorrectionRequest",
      tournaments: "Tournament",
      hafapass_tournament_bindings: "HafapassTournamentBinding",
      divisions: "Division",
      teams: "Team",
      roster_entries: "RosterEntry",
      class_cohorts: "ClassCohort",
      team_class_memberships: "TeamClassMembership",
      standings: "Standing",
      tournament_champions: "TournamentChampion",
      tournament_champion_credits: "TournamentChampionCredit",
      game_day_notes: "GameDayNote",
      tournament_alerts: "TournamentAlert",
      tournament_updates: "TournamentUpdate",
      article_links: "ArticleLink",
      media_assets: "MediaAsset",
      sponsors: "Sponsor",
      prediction_polls: "PredictionPoll",
      prediction_votes: "PredictionVote",
      content_ingest_items: "ContentIngestItem",
      budget_lines: "BudgetLine",
      campaign_events: "CampaignEvent",
      campaign_posts: "CampaignPost",
      pledges: "Pledge",
      ledger_entries: "LedgerEntry",
      pending_receipt_uploads: "PendingReceiptUpload",
      hafapass_event_snapshots: "HafapassEventSnapshot"
    }.freeze

    ORIGINAL_TABLES = %i[users admin_whitelists campaign_memberships campaign_invitations host_campaigns games].freeze

    TRIGGER_TYPE_BITS = {
      "ROW" => 1,
      "STATEMENT" => 0,
      "BEFORE" => 2,
      "AFTER" => 0,
      "INSTEAD OF" => 64,
      "INSERT" => 4,
      "DELETE" => 8,
      "UPDATE" => 16,
      "TRUNCATE" => 32
    }.freeze

    def self.install!(connection = ActiveRecord::Base.connection, version: nil)
      return unless connection.table_exists?(:audit_events)

      connection.transaction do
        connection.execute("SET LOCAL lock_timeout = '2s'")
        connection.execute("SET LOCAL statement_timeout = '30s'")
        resolved_version = resolve_version(connection, version)
        connection.execute(REDACT_SQL)
        connection.execute(REDACT_CHANGES_SQL)
        connection.execute(PICK_KEYS_SQL)
        if resolved_version == 9
          connection.execute(privacy_sql)
          connection.execute(<<~SQL)
            INSERT INTO audit_capture_v9_floor (version)
            SELECT 9 WHERE NOT EXISTS (SELECT 1 FROM audit_capture_v9_floor WHERE version = 9)
            ON CONFLICT DO NOTHING
          SQL
        end
        connection.execute(resolved_version == 9 ? CAPTURE_SQL : CAPTURE_SQL_V8)
        connection.execute("COMMENT ON FUNCTION fd_audit_capture() IS 'FD audit capture v#{resolved_version}'")
        connection.execute(<<~SQL)
          CREATE OR REPLACE FUNCTION fd_audit_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN
            RAISE EXCEPTION '% is append-only and cannot be modified or deleted', TG_TABLE_NAME;
          END;
          $$;
        SQL

        # Upgrades replace functions in place. For bootstrap or repair, install source triggers
        # first and append-only triggers last. A source writer can still be appending an audit row.
        RECORD_TYPES.each do |table, record_type|
          next unless connection.table_exists?(table)

          if resolved_version == 2 && !ORIGINAL_TABLES.include?(table)
            connection.execute("DROP TRIGGER IF EXISTS fd_audit_capture ON #{table}")
            connection.execute("DROP TRIGGER IF EXISTS fd_audit_capture_delete ON #{table}")
            next
          end

          ensure_trigger(connection, table, "fd_audit_capture",
            timing: "AFTER", events: %w[INSERT UPDATE], function: "fd_audit_capture", args: [ record_type ])
          ensure_trigger(connection, table, "fd_audit_capture_delete",
            timing: "BEFORE", events: %w[DELETE], function: "fd_audit_capture", args: [ record_type ])
        end

        if resolved_version == 9
          ensure_trigger(connection, :hafapass_tournament_bindings, "fd_audit_binding_guard",
            timing: "BEFORE", events: %w[INSERT UPDATE DELETE], function: "fd_audit_binding_guard")
          ensure_trigger(connection, :hafapass_tournament_bindings, "fd_audit_binding_no_truncate",
            timing: "BEFORE", events: %w[TRUNCATE], function: "fd_audit_binding_guard", level: "STATEMENT")
          ensure_trigger(connection, :tournaments, "fd_audit_publication_policy_origin",
            timing: "BEFORE", events: %w[UPDATE], columns: %w[roster_publication_policy],
            function: "fd_audit_publication_policy_origin")
        end

        %i[audit_events audit_checkpoints].each do |table|
          next unless connection.table_exists?(table)

          ensure_trigger(connection, table, "fd_audit_immutable",
            timing: "BEFORE", events: %w[UPDATE DELETE], function: "fd_audit_immutable")
          ensure_trigger(connection, table, "fd_audit_immutable_truncate",
            timing: "BEFORE", events: %w[TRUNCATE], function: "fd_audit_immutable", level: "STATEMENT")
        end
        if resolved_version == 9
          ensure_trigger(connection, :audit_events, "fd_audit_enforce_capture_floor",
            timing: "BEFORE", events: %w[INSERT], function: "fd_audit_enforce_capture_floor", level: "STATEMENT")
        end
      end
    end

    def self.ensure_trigger(connection, table, name, timing:, events:, function:, args: [], level: "ROW", columns: [])
      expected_type = trigger_type_mask(timing: timing, events: events, level: level)
      expected_args_hex = args.map { |arg| "#{arg.to_s.encode('UTF-8')}\0".b }.join.unpack1("H*")
      sorted_columns = columns.map(&:to_s).sort
      expected_columns_sql = "ARRAY[#{sorted_columns.map { |col| connection.quote(col) }.join(', ')}]::text[]"

      existing = connection.select_one(<<~SQL)
        SELECT t.tgenabled,
               (
                 NOT t.tgisinternal
                 AND t.tgconstraint = 0
                 AND t.tgqual IS NULL
                 AND t.tgoldtable IS NULL
                 AND t.tgnewtable IS NULL
                 AND t.tgfoid = to_regprocedure(format('%I.%I()', current_schema(), #{connection.quote(function)}))
                 AND t.tgtype = #{expected_type}
                 AND t.tgnargs = #{args.length}
                 AND encode(t.tgargs, 'hex') = #{connection.quote(expected_args_hex)}
                 AND coalesce(
                   (SELECT array_agg(a.attname::text ORDER BY a.attname)
                    FROM unnest(t.tgattr) AS col(attnum)
                    JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = col.attnum AND NOT a.attisdropped),
                   ARRAY[]::text[]
                 ) = #{expected_columns_sql}
               ) AS matches
        FROM pg_trigger t
        WHERE t.tgrelid = #{connection.quote(table)}::regclass
          AND t.tgname = #{connection.quote(name)}
      SQL

      if existing
        state = existing["tgenabled"]
        unless %w[O A].include?(state)
          raise ActiveRecord::MigrationError,
            "Unexpected trigger state #{state.inspect} for #{table}.#{name}; " \
            "re-enable or drop it under a bounded lock and re-run Audit::DatabaseTriggers.install!"
        end
        return if existing["matches"] == true
      end

      events_sql = events.map do |event|
        event == "UPDATE" && columns.any? ? "UPDATE OF #{columns.join(', ')}" : event
      end.join(" OR ")
      function_sql = "#{function}(#{args.map { |arg| connection.quote(arg) }.join(', ')})"

      connection.execute("LOCK TABLE #{table} IN SHARE ROW EXCLUSIVE MODE NOWAIT")
      connection.execute("DROP TRIGGER #{name} ON #{table}") if existing
      connection.execute("CREATE TRIGGER #{name} #{timing} #{events_sql} ON #{table} FOR EACH #{level} EXECUTE FUNCTION #{function_sql}")
    end
    private_class_method :ensure_trigger

    def self.trigger_type_mask(timing:, events:, level:)
      ([ timing, level ] + events).reduce(0) { |mask, key| mask | TRIGGER_TYPE_BITS.fetch(key) }
    end
    private_class_method :trigger_type_mask

    def self.resolve_version(connection, requested)
      floor = connection.table_exists?(:audit_capture_v9_floor)
      scopes = connection.table_exists?(:audit_privacy_scopes)
      bindings = connection.table_exists?(:hafapass_tournament_bindings)
      legacy_bindings = connection.table_exists?(:tournament_hafapass_bindings)
      expanded = connection.column_exists?(:teams, :hafapass_team_id) ||
        connection.column_exists?(:roster_entries, :expected_hafapass_player_id) ||
        connection.column_exists?(:games, :top_performer_entries_json) ||
        connection.column_exists?(:tournament_champions, :mvp_entries_json)
      checkpoints = connection.table_exists?(:audit_checkpoints)

      version = floor ? TRIGGER_VERSION : (checkpoints ? 8 : 2)
      if legacy_bindings || floor != scopes || floor != bindings || (expanded && !floor) || (floor && !checkpoints) || (requested && requested != version)
        raise ActiveRecord::MigrationError, "Audit version request or schema does not match the database capture floor"
      end

      version
    end
    private_class_method :resolve_version

    def self.require_pre_link!(connection, dropping_policy: false)
      connection.execute("SET LOCAL lock_timeout = '2s'")
      connection.execute("SET LOCAL statement_timeout = '30s'")
      # A destructive reversal is offline. Exclude every source of private
      # captures until the guarded migration commits.
      connection.execute(<<~SQL)
        LOCK TABLE games, hafapass_tournament_bindings, player_game_stats, roster_entries,
          teams, tournament_champions, tournaments IN SHARE ROW EXCLUSIVE MODE NOWAIT
      SQL
      linked = connection.select_value(<<~SQL)
        SELECT EXISTS (SELECT 1 FROM hafapass_tournament_bindings)
          OR EXISTS (SELECT 1 FROM audit_events WHERE metadata_json @> '{"linked_private":true}')
      SQL
      explicit_policy = dropping_policy && connection.select_value(<<~SQL)
        SELECT EXISTS (SELECT 1 FROM tournaments WHERE roster_publication_policy_origin = 'explicit')
      SQL
      return unless linked || explicit_policy

      raise ActiveRecord::IrreversibleMigration, "Linked privacy data or explicit publication settings require the expanded schema"
    end

    def self.remove_v9_helpers!(connection)
      connection.execute(<<~SQL)
        DROP TRIGGER fd_audit_enforce_capture_floor ON audit_events;
        DROP FUNCTION fd_audit_enforce_capture_floor();
        DROP FUNCTION fd_audit_binding_guard();
        DROP FUNCTION fd_audit_publication_policy_origin();
        DROP FUNCTION fd_audit_unbound_tournament(bigint);
        DROP FUNCTION fd_audit_lock_related(jsonb, jsonb, text, boolean);
        DROP FUNCTION fd_audit_lock_champion_archive_years(jsonb, jsonb, boolean, boolean);
        DROP FUNCTION fd_audit_lock_scope(text, bigint, boolean);
        DROP FUNCTION fd_audit_private_history(text, text);
        DROP FUNCTION fd_audit_bound_tournament(text);
        DROP FUNCTION fd_audit_linked_team(text);
        DROP FUNCTION fd_audit_linked_roster(text);
        DROP FUNCTION fd_audit_linked_game(text);
        DROP FUNCTION fd_audit_linked_champion(jsonb);
        DROP FUNCTION fd_audit_linked_champion_for_provenance(jsonb, boolean);
        DROP FUNCTION fd_audit_unconfirmed_bundled_champion_new(jsonb, jsonb, text, boolean, boolean);
        DROP FUNCTION fd_audit_unconfirmed_bundled_champion(jsonb);
        DROP FUNCTION fd_audit_bundled_champion_fingerprint(jsonb);
      SQL
    end

    def self.uninstall!(connection)
      raise ActiveRecord::IrreversibleMigration, "Audit capture v9 floor is active" if connection.table_exists?(:audit_capture_v9_floor)

      RECORD_TYPES.each_key do |table|
        next unless connection.table_exists?(table)

        connection.execute("DROP TRIGGER IF EXISTS fd_audit_capture ON #{table}")
        connection.execute("DROP TRIGGER IF EXISTS fd_audit_capture_delete ON #{table}")
      end
      %i[audit_events audit_checkpoints].each do |table|
        next unless connection.table_exists?(table)

        connection.execute("DROP TRIGGER IF EXISTS fd_audit_immutable ON #{table}")
        connection.execute("DROP TRIGGER IF EXISTS fd_audit_immutable_truncate ON #{table}")
      end
      connection.execute(<<~SQL)
        DROP FUNCTION IF EXISTS fd_audit_immutable();
        DROP FUNCTION IF EXISTS fd_audit_capture();
        DROP FUNCTION IF EXISTS fd_audit_pick_keys(jsonb, text[]);
        DROP FUNCTION IF EXISTS fd_audit_redact_changes(jsonb, jsonb, jsonb, jsonb);
        DROP FUNCTION IF EXISTS fd_audit_redact(jsonb);
      SQL
    end

    # Both trigger capture and legacy imports use this function, including for
    # nested objects and arrays in legacy ledger changes. Sensitive keys keep
    # their key name with "[Redacted]" for non-null values so edits stay visible.
    REDACT_SQL = <<~'SQL'.freeze
      CREATE OR REPLACE FUNCTION fd_audit_redact(payload jsonb) RETURNS jsonb
      LANGUAGE sql IMMUTABLE AS $$
        SELECT CASE jsonb_typeof(payload)
          WHEN 'object' THEN (
            SELECT coalesce(jsonb_object_agg(
              key,
              CASE
                WHEN regexp_replace(lower(key), '[^a-z0-9]', '', 'g') ~
                  '(voter.*(token|hash|key)|iphash|objectkey|storagekey|s3key|token|secret|password|signedurl|receiptkey|clerkid|lastscoremutationdigest|authorization|apikey|distributioncode|ciphertext)'
                THEN CASE WHEN value IN ('null'::jsonb, '"[Redacted · changed]"'::jsonb)
                  THEN value ELSE '"[Redacted]"'::jsonb END
                ELSE fd_audit_redact(value)
              END
            ), '{}')
            FROM jsonb_each(payload)
          )
          WHEN 'array' THEN (
            SELECT coalesce(jsonb_agg(fd_audit_redact(value) ORDER BY ordinal), '[]')
            FROM jsonb_array_elements(payload) WITH ORDINALITY AS entries(value, ordinal)
          )
          WHEN 'string' THEN CASE
            WHEN (payload #>> '{}') ~* '([?&](x-amz-[^=& ]+|x-goog-[^=& ]+|signature|sig|token|access_token|policy|key-pair-id|expires)=|/rails/active_storage/|Bearer [[:alnum:]_.-]+)'
            THEN '"[Redacted]"'::jsonb
            ELSE payload
          END
          ELSE payload
        END
      $$;
    SQL

    # Compare raw values only in PostgreSQL. The ledger receives sanitized values.
    REDACT_CHANGES_SQL = <<~'SQL'.freeze
      CREATE OR REPLACE FUNCTION fd_audit_redact_changes(
        old_raw jsonb, new_raw jsonb, old_clean jsonb, new_clean jsonb
      ) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
        SELECT CASE
          WHEN old_raw IS NOT DISTINCT FROM new_raw THEN new_clean
          WHEN old_clean = '"[Redacted]"'::jsonb AND new_clean = old_clean
            THEN '"[Redacted · changed]"'::jsonb
          WHEN jsonb_typeof(new_clean) = 'object' AND jsonb_typeof(old_clean) = 'object' THEN (
            SELECT coalesce(jsonb_object_agg(key,
              fd_audit_redact_changes(old_raw->key, new_raw->key, old_clean->key, value)), '{}')
            FROM jsonb_each(new_clean)
          )
          WHEN jsonb_typeof(new_clean) = 'array' AND jsonb_typeof(old_clean) = 'array' THEN (
            SELECT coalesce(jsonb_agg(fd_audit_redact_changes(
              old_raw->(ordinal - 1)::int, new_raw->(ordinal - 1)::int,
              old_clean->(ordinal - 1)::int, value) ORDER BY ordinal), '[]')
            FROM jsonb_array_elements(new_clean) WITH ORDINALITY AS entries(value, ordinal)
          )
          ELSE new_clean
        END
      $$;
    SQL

    PICK_KEYS_SQL = <<~'SQL'.freeze
      CREATE OR REPLACE FUNCTION fd_audit_pick_keys(payload jsonb, allowed_keys text[]) RETURNS jsonb
      LANGUAGE sql IMMUTABLE AS $$
        SELECT coalesce(
          (SELECT jsonb_object_agg(key, value)
           FROM jsonb_each(payload)
           WHERE key = ANY(allowed_keys)),
          '{}'::jsonb
        );
      $$;
    SQL

    CAPTURE_SQL_V8 = <<~SQL.freeze
      CREATE OR REPLACE FUNCTION fd_audit_capture() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE
        old_data jsonb := '{}';
        new_data jsonb := '{}';
        record_data jsonb;
        ignored_columns text[] := ARRAY['updated_at', 'lock_version'];
        operation text := coalesce(nullif(current_setting('app.audit_operation_id', true), ''),
          'tx-' || pg_current_xact_id()::text);
        parent_type text;
        parent_id bigint;
        audit_area text;
        label text;
        subject text;
        campaign_id bigint;
        season_id bigint;
        actor_name text := nullif(current_setting('app.audit_actor_name', true), '');
        actor_email text := nullif(current_setting('app.audit_actor_email', true), '');
        actor_type text := coalesce(nullif(current_setting('app.audit_actor_type', true), ''), 'system');
        actor_label text := coalesce(actor_name, actor_email, initcap(actor_type));
        event_request_id text := nullif(current_setting('app.audit_request_id', true), '');
        event_ip_address text := nullif(current_setting('app.audit_ip_address', true), '');
        audit_action text;
        verb text;
        description text;
      BEGIN
        IF TG_TABLE_NAME = 'hafapass_event_snapshots' THEN
          ignored_columns := ignored_columns || ARRAY['refreshing_until', 'fetched_at', 'last_error_at'];
        END IF;
        IF TG_OP = 'UPDATE' AND to_jsonb(OLD) - ignored_columns = to_jsonb(NEW) - ignored_columns THEN
          RETURN NULL;
        END IF;

        IF TG_OP <> 'INSERT' THEN
          old_data := fd_audit_redact(to_jsonb(OLD));
        END IF;
        IF TG_OP <> 'DELETE' THEN
          new_data := fd_audit_redact(to_jsonb(NEW));
        END IF;

        record_data := CASE WHEN TG_OP = 'DELETE' THEN old_data ELSE new_data END;
        IF TG_TABLE_NAME = 'prediction_votes' AND TG_OP IN ('INSERT', 'UPDATE') AND
          nullif(current_setting('app.audit_actor_id', true), '') IS NULL THEN
          actor_type := 'anonymous';
          actor_label := 'Anonymous';
          event_request_id := NULL;
          event_ip_address := NULL;
        END IF;
        campaign_id := (record_data->>'host_campaign_id')::bigint;
        season_id := (record_data->>'tournament_id')::bigint;
        audit_action := CASE TG_OP WHEN 'INSERT' THEN 'create' WHEN 'UPDATE' THEN 'update' ELSE 'delete' END;
        verb := CASE TG_OP WHEN 'INSERT' THEN 'created' WHEN 'UPDATE' THEN 'updated' ELSE 'deleted' END;

        CASE TG_TABLE_NAME
          WHEN 'site_publications' THEN
            audit_area := 'site_mode';
            label := format('Site Mode v%s (%s)', record_data->>'version_number', record_data->>'mode');
          WHEN 'host_campaigns' THEN
            audit_area := 'campaigns';
            label := record_data->>'title';
            campaign_id := (record_data->>'id')::bigint;
            subject := 'campaign ' || label;
            IF TG_OP = 'UPDATE' AND old_data->>'status' <> 'archived' AND new_data->>'status' = 'archived' THEN
              audit_action := 'campaign_archived';
              verb := 'archived';
            END IF;
          WHEN 'games' THEN
            audit_area := 'results';
            label := 'Game #' || coalesce(record_data->>'game_number', record_data->>'id');
            subject := label;
            IF current_setting('app.audit_action_override', true) IN ('score_recorded', 'score_corrected') THEN
              description := format('%s %s the result for %s', actor_label,
                CASE current_setting('app.audit_action_override', true) WHEN 'score_corrected' THEN 'corrected' ELSE 'recorded' END, label);
            ELSIF TG_OP = 'UPDATE' AND (old_data->'home_score', old_data->'away_score')
                IS DISTINCT FROM (new_data->'home_score', new_data->'away_score') THEN
              audit_action := 'score_updated';
              description := format('%s updated %s score from %s-%s to %s-%s', actor_label, label,
                coalesce(old_data->>'home_score', '—'), coalesce(old_data->>'away_score', '—'),
                coalesce(new_data->>'home_score', '—'), coalesce(new_data->>'away_score', '—'));
            ELSIF TG_OP = 'UPDATE' AND old_data->>'status' IS DISTINCT FROM new_data->>'status' THEN
              description := format('%s changed %s status from %s to %s', actor_label, label,
                replace(old_data->>'status', '_', ' '), replace(new_data->>'status', '_', ' '));
            END IF;
          WHEN 'player_game_stats' THEN
            audit_area := 'results';
            label := format('%s (Game #%s)', record_data->>'player_name_snapshot', record_data->>'game_id');
          WHEN 'score_correction_requests' THEN
            audit_area := 'results';
            label := format('Correction request #%s (Game #%s)', record_data->>'id', record_data->>'game_id');
            IF TG_OP = 'UPDATE' AND old_data->>'status' IS DISTINCT FROM new_data->>'status' THEN
              verb := new_data->>'status';
              audit_action := 'correction_' || verb;
            END IF;
          WHEN 'tournaments' THEN
            audit_area := 'schedule';
            label := coalesce(nullif(record_data->>'name', ''), 'Tournament #' || (record_data->>'id'));
          WHEN 'divisions' THEN
            audit_area := 'schedule';
            label := coalesce(nullif(record_data->>'name', ''), 'Division #' || (record_data->>'id'));
          WHEN 'teams' THEN
            audit_area := 'schedule';
            label := coalesce(nullif(record_data->>'display_name', ''), 'Team #' || (record_data->>'id'));
          WHEN 'roster_entries' THEN
            audit_area := 'schedule';
            label := coalesce(nullif(record_data->>'name', ''), 'Roster entry #' || (record_data->>'id'));
          WHEN 'class_cohorts' THEN
            audit_area := 'schedule';
            label := coalesce(nullif(record_data->>'display_name', ''), 'Class cohort #' || (record_data->>'id'));
          WHEN 'team_class_memberships' THEN
            audit_area := 'schedule';
            label := 'Team class membership #' || (record_data->>'id');
          WHEN 'standings' THEN
            audit_area := 'schedule';
            label := 'Standing #' || (record_data->>'id');
          WHEN 'tournament_champions' THEN
            audit_area := 'history';
            label := coalesce(nullif(record_data->>'champion_label', ''), 'Tournament champion #' || (record_data->>'id'));
          WHEN 'tournament_champion_credits' THEN
            audit_area := 'history';
            label := 'Champion credit #' || (record_data->>'id');
          WHEN 'game_day_notes' THEN
            audit_area := 'content';
            label := coalesce('Game-day notes for ' || (record_data->>'date'), 'Game-day notes #' || (record_data->>'id'));
          WHEN 'tournament_updates' THEN
            audit_area := 'content';
            label := record_data->>'title';
          WHEN 'tournament_alerts' THEN
            audit_area := 'content';
            label := coalesce(nullif(record_data->>'title', ''), 'Tournament alert #' || (record_data->>'id'));
          WHEN 'article_links' THEN
            audit_area := 'content';
            label := coalesce(nullif(record_data->>'title', ''), 'Article #' || (record_data->>'id'));
          WHEN 'media_assets' THEN
            audit_area := 'content';
            label := coalesce(nullif(record_data->>'title', ''), 'Media asset #' || (record_data->>'id'));
          WHEN 'sponsors' THEN
            audit_area := 'content';
            label := coalesce(nullif(record_data->>'name', ''), 'Sponsor #' || (record_data->>'id'));
          WHEN 'prediction_polls' THEN
            audit_area := 'content';
            label := coalesce(nullif(record_data->>'question', ''), 'Prediction poll #' || (record_data->>'id'));
          WHEN 'prediction_votes' THEN
            audit_area := 'content';
            label := 'Prediction vote #' || (record_data->>'id');
          WHEN 'content_ingest_items' THEN
            audit_area := 'content';
            label := coalesce(nullif(record_data->>'title', ''), 'Content ingest item #' || (record_data->>'id'));
          WHEN 'hafapass_event_snapshots' THEN
            audit_area := 'campaigns';
            label := coalesce('HafaPass snapshot for ' || nullif(record_data->>'organizer_slug', ''), 'HafaPass snapshot #' || (record_data->>'id'));
          WHEN 'campaign_events' THEN
            audit_area := 'campaigns';
            label := coalesce(nullif(record_data->>'title', ''), 'Campaign event #' || (record_data->>'id'));
          WHEN 'campaign_posts' THEN
            audit_area := 'campaigns';
            label := coalesce(nullif(record_data->>'title', ''), 'Campaign post #' || (record_data->>'id'));
          WHEN 'budget_lines' THEN
            audit_area := 'finance';
            label := coalesce(nullif(record_data->>'category', ''), 'Budget line #' || (record_data->>'id'));
          WHEN 'pledges' THEN
            audit_area := 'finance';
            label := coalesce(nullif(record_data->>'donor_name', ''), 'Pledge #' || (record_data->>'id'));
          WHEN 'ledger_entries' THEN
            audit_area := 'finance';
            label := 'Ledger entry #' || (record_data->>'id');
          WHEN 'pending_receipt_uploads' THEN
            audit_area := 'finance';
            label := 'Receipt upload #' || (record_data->>'id');
          WHEN 'permission_grants' THEN
            audit_area := 'access';
            label := format('%s · %s', record_data->>'email', replace(record_data->>'capability', '_', ' '));
            IF record_data->>'scope_type' = 'tournament' THEN
              season_id := (record_data->>'scope_id')::bigint;
            ELSIF record_data->>'scope_type' = 'campaign' THEN
              campaign_id := (record_data->>'scope_id')::bigint;
            END IF;
          ELSE
            audit_area := 'access';
            label := record_data->>'email';
            IF TG_TABLE_NAME = 'campaign_memberships' THEN
              SELECT email INTO label FROM users WHERE id = (record_data->>'user_id')::bigint;
            END IF;
            label := coalesce(label, TG_ARGV[0] || ' #' || (record_data->>'id'));
            subject := 'access for ' || label;
        END CASE;

        label := coalesce(nullif(label, ''), TG_ARGV[0] || ' #' || (record_data->>'id'));
        subject := coalesce(subject, label);

        IF TG_TABLE_NAME = 'tournaments' THEN
          season_id := (record_data->>'id')::bigint;
        ELSIF TG_TABLE_NAME IN ('roster_entries', 'team_class_memberships') THEN
          parent_type := 'Team';
          parent_id := (record_data->>'team_id')::bigint;
          SELECT tournament_id INTO season_id FROM teams WHERE id = parent_id;
        ELSIF TG_TABLE_NAME = 'player_game_stats' THEN
          parent_type := 'Game';
          parent_id := (record_data->>'game_id')::bigint;
          SELECT tournament_id INTO season_id FROM games WHERE id = parent_id;
        ELSIF TG_TABLE_NAME = 'prediction_votes' THEN
          parent_type := 'PredictionPoll';
          parent_id := (record_data->>'prediction_poll_id')::bigint;
          SELECT tournament_id INTO season_id FROM prediction_polls WHERE id = parent_id;
        ELSIF TG_TABLE_NAME = 'tournament_champion_credits' THEN
          parent_type := 'TournamentChampion';
          parent_id := (record_data->>'tournament_champion_id')::bigint;
          SELECT tournament_id INTO season_id FROM tournament_champions WHERE id = parent_id;
        ELSIF TG_TABLE_NAME = 'hafapass_event_snapshots' THEN
          -- A snapshot can serve multiple campaigns. Assign a campaign only when unambiguous.
          SELECT CASE WHEN count(*) = 1 THEN min(id) END,
                 CASE WHEN count(DISTINCT tournament_id) = 1 THEN min(tournament_id) END
          INTO campaign_id, season_id FROM host_campaigns
          WHERE hafapass_organizer_slug = record_data->>'organizer_slug'
             OR hafapass_tournament_organizer_slug = record_data->>'organizer_slug';
        END IF;

        IF season_id IS NULL AND parent_id IS NOT NULL AND TG_OP = 'DELETE' THEN
          -- A cascaded DELETE can run after its parent row has disappeared.
          SELECT tournament_id INTO season_id FROM audit_events
          WHERE operation_id = operation AND after_json = '{}'::jsonb
            AND record_type = parent_type AND record_id = parent_id::text
          ORDER BY id DESC LIMIT 1;
        END IF;

        IF season_id IS NULL AND campaign_id IS NOT NULL THEN
          SELECT tournament_id INTO season_id FROM host_campaigns WHERE id = campaign_id;
        END IF;

        IF TG_OP = 'UPDATE' THEN
          new_data := fd_audit_redact_changes(to_jsonb(OLD), to_jsonb(NEW), old_data, new_data);
        END IF;

        INSERT INTO audit_events (
          operation_id, actor_type, actor_id, actor_name, actor_email, actor_role,
          area, action, record_type, record_id, record_label, tournament_id, host_campaign_id,
          summary, before_json, after_json, reason, request_id, http_method, route_path, ip_address
        ) VALUES (
          operation,
          actor_type, nullif(current_setting('app.audit_actor_id', true), '')::bigint,
          actor_name, actor_email, nullif(current_setting('app.audit_actor_role', true), ''),
          audit_area, coalesce(nullif(current_setting('app.audit_action_override', true), ''), audit_action),
          TG_ARGV[0], record_data->>'id', label, season_id, campaign_id,
          coalesce(description, format('%s %s %s', actor_label, verb, subject)),
          old_data, new_data,
          fd_audit_redact(to_jsonb(nullif(current_setting('app.audit_reason', true), ''))) #>> '{}',
          event_request_id,
          nullif(current_setting('app.audit_http_method', true), ''),
          fd_audit_redact(to_jsonb(nullif(current_setting('app.audit_route_path', true), ''))) #>> '{}',
          event_ip_address
        );
        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;
        RETURN NULL;
      END;
      $$;
    SQL

    def self.privacy_sql
      <<~SQL
        -- The old installer only knows its original trigger names. Even if it is
        -- run by mistake, the independent guard rejects inserts from the v8 body.
        CREATE OR REPLACE FUNCTION fd_audit_enforce_capture_floor() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_proc WHERE oid = 'fd_audit_capture()'::regprocedure
            AND strpos(prosrc, 'fd_audit_lock_related(') > 0
          ) OR NOT EXISTS (
            SELECT 1 FROM audit_capture_v9_floor WHERE version = 9
          ) THEN
            RAISE EXCEPTION 'Database requires audit capture v9';
          END IF;
          RETURN NULL;
        END;
        $$;

        -- Readers share the relevant scope. Topology writers take it exclusively
        -- and leave a row version so older snapshots fail closed, including when
        -- the topology transaction created the first epoch row for that scope.
        CREATE OR REPLACE FUNCTION fd_audit_lock_scope(scope text, resource bigint, exclusive_access boolean)
        RETURNS void LANGUAGE plpgsql AS $$
        DECLARE
          lock_key bigint := hashtextextended('fd.audit.privacy.' || scope || '.' || resource, 0);
          locked boolean;
        BEGIN
          IF resource IS NULL THEN RETURN; END IF;

          locked := CASE WHEN exclusive_access THEN pg_try_advisory_xact_lock(lock_key)
                         ELSE pg_try_advisory_xact_lock_shared(lock_key) END;
          IF NOT locked THEN
            RAISE EXCEPTION 'Concurrent audit privacy topology change' USING ERRCODE = '55P03';
          END IF;

          IF exclusive_access THEN
            INSERT INTO audit_privacy_scopes (scope_kind, scope_id) VALUES (scope, resource)
            ON CONFLICT (scope_kind, scope_id) DO UPDATE SET scope_id = EXCLUDED.scope_id;
          ELSIF current_setting('transaction_isolation') IN ('repeatable read', 'serializable') THEN
            PERFORM 1 FROM audit_privacy_scopes
              WHERE scope_kind = scope AND scope_id = resource FOR SHARE NOWAIT;
            IF NOT FOUND THEN
              IF NOT pg_try_advisory_xact_lock(lock_key) THEN
                RAISE EXCEPTION 'Concurrent audit privacy scope initialization' USING ERRCODE = '55P03';
              END IF;
              INSERT INTO audit_privacy_scopes (scope_kind, scope_id) VALUES (scope, resource)
              ON CONFLICT (scope_kind, scope_id) DO NOTHING;
            END IF;
          END IF;
        END;
        $$;

        CREATE OR REPLACE FUNCTION fd_audit_bundled_champion_fingerprint(image jsonb) RETURNS boolean
        LANGUAGE sql IMMUTABLE AS $$
          SELECT coalesce(
            EXISTS (
              SELECT 1
              FROM (VALUES #{ChampionProvenance.fingerprints_values_sql}) AS archive(slug, source)
              WHERE archive.slug = image->>'slug' AND archive.source = image->>'source'
            ),
            false
          );
        $$;

        -- Bundled year-only archive rows retain conservative year-wide privacy unless
        -- positively confirmed for their current tournament by a trusted user in audit_events
        -- with no later tournament_id change or inferred-year reset superseding that proof.
        CREATE OR REPLACE FUNCTION fd_audit_unconfirmed_bundled_champion(image jsonb) RETURNS boolean
        LANGUAGE sql VOLATILE AS $$
          SELECT coalesce(
            fd_audit_bundled_champion_fingerprint(image)
            AND NOT coalesce((image->>'tournament_inferred_from_year')::boolean, false)
            AND coalesce(image->'mvp_entries_json', '[]'::jsonb) = '[]'::jsonb
            AND NOT (
              image->>'tournament_id' IS NOT NULL AND EXISTS (
                SELECT 1 FROM audit_events a
                WHERE a.record_type = 'TournamentChampion'
                  AND a.record_id = (image->>'id')
                  AND a.actor_type = 'user'
                  AND a.actor_id IS NOT NULL
                  AND (a.after_json->>'tournament_id') = (image->>'tournament_id')
                  AND (
                    (a.action = 'create'
                      AND NOT coalesce((a.after_json->>'tournament_inferred_from_year')::boolean, false))
                    OR (a.action = 'tournament_confirmed'
                      AND NOT coalesce((a.after_json->>'tournament_inferred_from_year')::boolean, false))
                    OR (a.action = 'update' AND (
                      (a.before_json @> '{"tournament_inferred_from_year":true}'
                        AND a.after_json @> '{"tournament_inferred_from_year":false}')
                      OR (
                        (a.before_json->>'tournament_id') IS DISTINCT FROM (a.after_json->>'tournament_id')
                        AND NOT coalesce((a.after_json->>'tournament_inferred_from_year')::boolean, false)
                      )
                    ))
                  )
                  AND NOT EXISTS (
                    SELECT 1 FROM audit_events later
                    WHERE later.record_type = 'TournamentChampion'
                      AND later.record_id = (image->>'id')
                      AND later.id > a.id
                      AND (
                        (later.before_json->>'tournament_id') IS DISTINCT FROM (later.after_json->>'tournament_id')
                        OR (later.action <> 'delete'
                          AND (later.after_json->>'tournament_id') IS DISTINCT FROM (image->>'tournament_id'))
                        OR later.after_json @> '{"tournament_inferred_from_year":true}'
                      )
                  )
              )
            ),
            false
          );
        $$;

        -- Classifies the post-mutation bundled champion image before its audit event is appended.
        CREATE OR REPLACE FUNCTION fd_audit_unconfirmed_bundled_champion_new(
          old_row jsonb, new_row jsonb, op text, trusted_user boolean, confirmed_override boolean
        ) RETURNS boolean
        LANGUAGE sql VOLATILE AS $$
          SELECT CASE
            WHEN op = 'DELETE' OR new_row = '{}'::jsonb THEN false
            WHEN NOT fd_audit_bundled_champion_fingerprint(new_row) THEN false
            WHEN coalesce((new_row->>'tournament_inferred_from_year')::boolean, false) THEN false
            WHEN coalesce(new_row->'mvp_entries_json', '[]'::jsonb) <> '[]'::jsonb THEN false
            WHEN new_row->>'tournament_id' IS NULL THEN true
            WHEN op = 'INSERT' THEN NOT coalesce(trusted_user, false)
            WHEN (old_row->>'tournament_id') IS DISTINCT FROM (new_row->>'tournament_id')
              THEN NOT coalesce(trusted_user, false)
            WHEN coalesce((old_row->>'tournament_inferred_from_year')::boolean, false)
              THEN NOT coalesce(trusted_user, false)
            WHEN coalesce(confirmed_override, false) AND coalesce(trusted_user, false) THEN false
            ELSE fd_audit_unconfirmed_bundled_champion(new_row)
          END;
        $$;

        CREATE OR REPLACE FUNCTION fd_audit_lock_champion_archive_years(
          old_row jsonb, new_row jsonb, old_unconfirmed boolean, new_unconfirmed boolean
        ) RETURNS void LANGUAGE plpgsql AS $$
        DECLARE
          resource bigint;
        BEGIN
          FOR resource IN
            SELECT DISTINCT (entry.image->>'year')::bigint AS year
            FROM (VALUES (old_row, coalesce(old_unconfirmed, false)), (new_row, coalesce(new_unconfirmed, false)))
              AS entry(image, unconfirmed)
            WHERE entry.image->>'year' IS NOT NULL
              AND (entry.image->>'tournament_id' IS NULL
                OR entry.image->>'tournament_inferred_from_year' = 'true'
                OR entry.unconfirmed)
            ORDER BY year
          LOOP
            PERFORM fd_audit_lock_scope('archive year', resource, false);
          END LOOP;
        END;
        $$;

        -- Traverse old and new parent paths. Lock each level before reading the
        -- topology needed to find the next, always in ID order within a level.
        CREATE OR REPLACE FUNCTION fd_audit_lock_related(old_row jsonb, new_row jsonb, source text, topology boolean)
        RETURNS void LANGUAGE plpgsql AS $$
        DECLARE
          game_ids bigint[] := ARRAY[(old_row->>'game_id')::bigint, (new_row->>'game_id')::bigint];
          roster_ids bigint[] := ARRAY[(old_row->>'roster_entry_id')::bigint, (new_row->>'roster_entry_id')::bigint];
          team_ids bigint[] := ARRAY[
            (old_row->>'team_id')::bigint, (new_row->>'team_id')::bigint,
            (old_row->>'home_team_id')::bigint, (old_row->>'away_team_id')::bigint,
            (new_row->>'home_team_id')::bigint, (new_row->>'away_team_id')::bigint
          ];
          tournament_ids bigint[] := ARRAY[(old_row->>'tournament_id')::bigint, (new_row->>'tournament_id')::bigint];
          resource bigint;
          record_id bigint := coalesce(new_row->>'id', old_row->>'id')::bigint;
        BEGIN
          IF source = 'player_game_stats' THEN
            FOR resource IN SELECT DISTINCT id FROM unnest(game_ids) AS id WHERE id IS NOT NULL ORDER BY id LOOP
              PERFORM fd_audit_lock_scope('game', resource, false);
            END LOOP;
            SELECT team_ids || array_agg(home_team_id) || array_agg(away_team_id),
                   tournament_ids || array_agg(tournament_id)
            INTO team_ids, tournament_ids FROM games WHERE id = ANY(game_ids);

            FOR resource IN SELECT DISTINCT id FROM unnest(roster_ids) AS id WHERE id IS NOT NULL ORDER BY id LOOP
              PERFORM fd_audit_lock_scope('roster', resource, false);
            END LOOP;
            team_ids := team_ids || ARRAY(SELECT team_id FROM roster_entries WHERE id = ANY(roster_ids));
          END IF;

          IF topology THEN
            CASE source
              WHEN 'games' THEN PERFORM fd_audit_lock_scope('game', record_id, true);
              WHEN 'roster_entries' THEN PERFORM fd_audit_lock_scope('roster', record_id, true);
              WHEN 'teams' THEN PERFORM fd_audit_lock_scope('team', record_id, true);
              ELSE NULL;
            END CASE;
          END IF;

          FOR resource IN SELECT DISTINCT id FROM unnest(team_ids) AS id WHERE id IS NOT NULL ORDER BY id LOOP
            PERFORM fd_audit_lock_scope('team', resource, false);
            tournament_ids := array_append(tournament_ids, (SELECT tournament_id FROM teams WHERE id = resource));
          END LOOP;

          FOR resource IN SELECT DISTINCT id FROM unnest(tournament_ids) AS id WHERE id IS NOT NULL ORDER BY id LOOP
            PERFORM fd_audit_lock_scope('tournament', resource, false);
          END LOOP;
        END;
        $$;

        CREATE OR REPLACE FUNCTION fd_audit_unbound_tournament(resource bigint) RETURNS boolean
        LANGUAGE plpgsql AS $$
        BEGIN
          PERFORM fd_audit_lock_scope('tournament', resource, false);
          RETURN NOT EXISTS (SELECT 1 FROM hafapass_tournament_bindings WHERE tournament_id = resource);
        END;
        $$;

        CREATE OR REPLACE FUNCTION fd_audit_binding_guard() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE
          bound_year integer;
          isolation_level text;
        BEGIN
          IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
            RAISE EXCEPTION 'HafaPass binding removal requires a reviewed privacy migration';
          END IF;
          IF TG_OP = 'INSERT' THEN
            isolation_level := current_setting('transaction_isolation');
            IF isolation_level <> 'read committed' THEN
              RAISE EXCEPTION 'Initial HafaPass binding requires read committed transaction isolation (current: %)', isolation_level
                USING ERRCODE = '25000';
            END IF;
            PERFORM fd_audit_lock_scope('tournament', NEW.tournament_id, true);
            SELECT year INTO bound_year FROM tournaments WHERE id = NEW.tournament_id;
            PERFORM fd_audit_lock_scope('archive year', bound_year, true);
            IF bound_year IS NOT NULL AND EXISTS (
              SELECT 1 FROM tournament_champions c
              WHERE c.year = bound_year AND fd_audit_unconfirmed_bundled_champion(to_jsonb(c))
            ) THEN
              RAISE EXCEPTION 'Unreconciled bundled archive champion for year %; drain pre-p2.17 importers and run audit:reconcile_champion_provenance before binding', bound_year;
            END IF;
          ELSIF (OLD.id, OLD.tournament_id, OLD.external_event_id) IS DISTINCT FROM
              (NEW.id, NEW.tournament_id, NEW.external_event_id) THEN
            RAISE EXCEPTION 'HafaPass binding identity is immutable';
          END IF;
          RETURN NEW;
        END;
        $$;

        CREATE OR REPLACE FUNCTION fd_audit_publication_policy_origin() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF OLD.roster_publication_policy_origin = NEW.roster_publication_policy_origin THEN
            NEW.roster_publication_policy_origin := 'explicit';
          END IF;
          RETURN NEW;
        END;
        $$;

        CREATE OR REPLACE FUNCTION fd_audit_private_history(kind text, resource_id text) RETURNS boolean
        LANGUAGE sql VOLATILE AS $$
          SELECT EXISTS (
            SELECT 1 FROM audit_events
            WHERE record_type = kind AND record_id = resource_id AND metadata_json @> '{"linked_private":true}'
          );
        $$;

        CREATE OR REPLACE FUNCTION fd_audit_bound_tournament(resource_id text) RETURNS boolean
        LANGUAGE sql VOLATILE AS $$
          SELECT EXISTS (SELECT 1 FROM hafapass_tournament_bindings WHERE tournament_id = resource_id::bigint);
        $$;

        -- JSON access keeps the v9 functions usable at every intermediate expand
        -- version as the new columns arrive in independent transactions.
        CREATE OR REPLACE FUNCTION fd_audit_linked_team(resource_id text) RETURNS boolean
        LANGUAGE sql VOLATILE AS $$
          SELECT fd_audit_private_history('Team', resource_id) OR EXISTS (
            SELECT 1 FROM teams t WHERE t.id = resource_id::bigint
            AND (to_jsonb(t)->>'hafapass_team_id' IS NOT NULL OR fd_audit_bound_tournament(t.tournament_id::text))
          );
        $$;

        CREATE OR REPLACE FUNCTION fd_audit_linked_roster(resource_id text) RETURNS boolean
        LANGUAGE sql VOLATILE AS $$
          SELECT fd_audit_private_history('RosterEntry', resource_id) OR EXISTS (
            SELECT 1 FROM roster_entries r WHERE r.id = resource_id::bigint
            AND (to_jsonb(r)->>'expected_hafapass_player_id' IS NOT NULL OR fd_audit_linked_team(r.team_id::text))
          );
        $$;

        CREATE OR REPLACE FUNCTION fd_audit_linked_game(resource_id text) RETURNS boolean
        LANGUAGE sql VOLATILE AS $$
          SELECT fd_audit_private_history('Game', resource_id) OR EXISTS (
            SELECT 1 FROM games g WHERE g.id = resource_id::bigint
            AND (fd_audit_bound_tournament(g.tournament_id::text)
              OR fd_audit_linked_team(g.home_team_id::text) OR fd_audit_linked_team(g.away_team_id::text))
          );
        $$;

        CREATE OR REPLACE FUNCTION fd_audit_linked_champion_for_provenance(image jsonb, unconfirmed boolean) RETURNS boolean
        LANGUAGE sql VOLATILE AS $$
          SELECT fd_audit_bound_tournament(image->>'tournament_id')
            OR ((image->>'year') IS NOT NULL
              AND ((image->>'tournament_id') IS NULL
                OR (image->>'tournament_inferred_from_year') = 'true'
                OR coalesce(unconfirmed, false))
              AND EXISTS (
                SELECT 1 FROM hafapass_tournament_bindings b JOIN tournaments t ON t.id = b.tournament_id
                WHERE t.year = (image->>'year')::integer
              ));
        $$;

        CREATE OR REPLACE FUNCTION fd_audit_linked_champion(image jsonb) RETURNS boolean
        LANGUAGE sql VOLATILE AS $$
          SELECT fd_audit_linked_champion_for_provenance(image, fd_audit_unconfirmed_bundled_champion(image));
        $$;
      SQL
    end
    private_class_method :privacy_sql

    CAPTURE_SQL = <<~SQL.freeze
      CREATE OR REPLACE FUNCTION fd_audit_capture() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE
        raw_old jsonb := '{}';
        raw_new jsonb := '{}';
        old_data jsonb := '{}';
        new_data jsonb := '{}';
        record_data jsonb;
        ignored_columns text[] := ARRAY['updated_at', 'lock_version', 'tournament_inferred_from_year'];
        binding_diff_columns text[] := ARRAY[
          'tournament_id', 'external_event_id', 'sync_enabled', 'outage_masked_at', 'archived_at'
        ];
        binding_allowlist text[] := ARRAY[
          'id', 'tournament_id', 'sync_enabled',
          'outage_masked_at', 'archived_at', 'created_at', 'updated_at'
        ];
        allowlist text[];
        tx_operation text := 'tx-' || pg_current_xact_id()::text;
        linked_private boolean := false;
        champion_assignment boolean := false;
        protected_context boolean := false;
        champion_old_unconfirmed boolean := false;
        champion_new_unconfirmed boolean := false;
        operation text := coalesce(nullif(current_setting('app.audit_operation_id', true), ''),
          'tx-' || pg_current_xact_id()::text);
        parent_type text;
        parent_id bigint;
        audit_area text;
        label text;
        subject text;
        campaign_id bigint;
        season_id bigint;
        actor_name text := nullif(current_setting('app.audit_actor_name', true), '');
        actor_email text := nullif(current_setting('app.audit_actor_email', true), '');
        actor_type text := current_setting('app.audit_actor_type', true);
        actor_id_text text := current_setting('app.audit_actor_id', true);
        actor_id bigint;
        actor_label text;
        action_override text := current_setting('app.audit_action_override', true);
        event_request_id text := nullif(current_setting('app.audit_request_id', true), '');
        event_ip_address text := nullif(current_setting('app.audit_ip_address', true), '');
        audit_action text;
        verb text;
        description text;
      BEGIN
        IF TG_OP <> 'INSERT' THEN
          raw_old := to_jsonb(OLD);
        END IF;
        IF TG_OP <> 'DELETE' THEN
          raw_new := to_jsonb(NEW);
        END IF;

        IF actor_type = 'user' AND actor_id_text ~ '^[1-9][0-9]{0,18}$' THEN
          IF actor_id_text::numeric <= 9223372036854775807 THEN
            actor_id := actor_id_text::bigint;
          END IF;
        END IF;
        actor_type := CASE WHEN actor_id IS NOT NULL THEN 'user'
                           WHEN actor_type = 'anonymous' THEN 'anonymous' ELSE 'system' END;
        actor_label := coalesce(actor_name, actor_email, initcap(actor_type));

        action_override := CASE
          WHEN TG_TABLE_NAME = 'games' AND TG_OP IN ('INSERT', 'UPDATE')
            AND action_override IN ('score_recorded', 'score_corrected', 'bracket_review_resolved')
            THEN action_override
          WHEN TG_TABLE_NAME = 'tournament_champions' AND TG_OP = 'UPDATE'
            AND action_override = 'tournament_confirmed'
            AND actor_id IS NOT NULL
            AND raw_new->>'tournament_id' IS NOT NULL
            AND NOT coalesce((raw_new->>'tournament_inferred_from_year')::boolean, false)
            THEN action_override
        END;

        champion_assignment := TG_TABLE_NAME = 'tournament_champions' AND TG_OP = 'UPDATE'
          AND (
            (raw_old->'tournament_inferred_from_year') IS DISTINCT FROM (raw_new->'tournament_inferred_from_year')
            OR action_override IS NOT DISTINCT FROM 'tournament_confirmed'
          );
        IF champion_assignment THEN
          ignored_columns := array_remove(ignored_columns, 'tournament_inferred_from_year');
        END IF;

        IF TG_TABLE_NAME = 'hafapass_event_snapshots' THEN
          ignored_columns := ignored_columns || ARRAY['refreshing_until', 'fetched_at', 'last_error_at'];
        END IF;

        IF TG_TABLE_NAME = 'hafapass_tournament_bindings' THEN
          IF TG_OP = 'UPDATE' AND
            fd_audit_pick_keys(raw_old, binding_diff_columns) = fd_audit_pick_keys(raw_new, binding_diff_columns) THEN
            RETURN NULL;
          END IF;
        ELSIF TG_OP = 'UPDATE' AND action_override IS DISTINCT FROM 'tournament_confirmed'
          AND raw_old - ignored_columns = raw_new - ignored_columns THEN
          RETURN NULL;
        END IF;

        record_data := CASE WHEN TG_OP = 'DELETE' THEN raw_old ELSE raw_new END;

        IF TG_TABLE_NAME = 'prediction_votes' AND TG_OP IN ('INSERT', 'UPDATE') AND actor_id IS NULL THEN
          actor_type := 'anonymous';
          actor_label := 'Anonymous';
          event_request_id := NULL;
          event_ip_address := NULL;
        END IF;
        campaign_id := (record_data->>'host_campaign_id')::bigint;
        season_id := (record_data->>'tournament_id')::bigint;
        audit_action := CASE TG_OP WHEN 'INSERT' THEN 'create' WHEN 'UPDATE' THEN 'update' ELSE 'delete' END;
        verb := CASE
          WHEN action_override = 'tournament_confirmed' THEN 'confirmed'
          WHEN TG_OP = 'INSERT' THEN 'created'
          WHEN TG_OP = 'UPDATE' THEN 'updated'
          ELSE 'deleted'
        END;

        IF TG_TABLE_NAME IN ('teams', 'roster_entries', 'player_game_stats', 'games', 'tournament_champions') THEN
          IF TG_TABLE_NAME = 'tournament_champions' THEN
            champion_old_unconfirmed := (TG_OP <> 'INSERT') AND fd_audit_unconfirmed_bundled_champion(raw_old);
            champion_new_unconfirmed := fd_audit_unconfirmed_bundled_champion_new(
              raw_old, raw_new, TG_OP, actor_id IS NOT NULL,
              action_override IS NOT DISTINCT FROM 'tournament_confirmed'
            );
          END IF;
          PERFORM fd_audit_lock_related(raw_old, raw_new, TG_TABLE_NAME, TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND CASE TG_TABLE_NAME
            WHEN 'teams' THEN (raw_old->'tournament_id', raw_old->'hafapass_team_id')
              IS DISTINCT FROM (raw_new->'tournament_id', raw_new->'hafapass_team_id')
            WHEN 'roster_entries' THEN (raw_old->'team_id', raw_old->'expected_hafapass_player_id')
              IS DISTINCT FROM (raw_new->'team_id', raw_new->'expected_hafapass_player_id')
            WHEN 'games' THEN (raw_old->'tournament_id', raw_old->'home_team_id', raw_old->'away_team_id',
                coalesce(raw_old->'top_performer_entries_json' <> '[]', false))
              IS DISTINCT FROM (raw_new->'tournament_id', raw_new->'home_team_id', raw_new->'away_team_id',
                coalesce(raw_new->'top_performer_entries_json' <> '[]', false))
            ELSE false
          END));
          IF TG_TABLE_NAME = 'tournament_champions' THEN
            PERFORM fd_audit_lock_champion_archive_years(raw_old, raw_new, champion_old_unconfirmed, champion_new_unconfirmed);
          END IF;
        END IF;

        IF TG_TABLE_NAME = 'tournaments' THEN
          season_id := (record_data->>'id')::bigint;
        ELSIF TG_TABLE_NAME IN ('roster_entries', 'team_class_memberships') THEN
          parent_type := 'Team';
          parent_id := (record_data->>'team_id')::bigint;
          SELECT tournament_id INTO season_id FROM teams WHERE id = parent_id;
        ELSIF TG_TABLE_NAME = 'player_game_stats' THEN
          parent_type := 'Game';
          parent_id := (record_data->>'game_id')::bigint;
          SELECT tournament_id INTO season_id FROM games WHERE id = parent_id;
        ELSIF TG_TABLE_NAME = 'prediction_votes' THEN
          parent_type := 'PredictionPoll';
          parent_id := (record_data->>'prediction_poll_id')::bigint;
          SELECT tournament_id INTO season_id FROM prediction_polls WHERE id = parent_id;
        ELSIF TG_TABLE_NAME = 'tournament_champion_credits' THEN
          parent_type := 'TournamentChampion';
          parent_id := (record_data->>'tournament_champion_id')::bigint;
          SELECT tournament_id INTO season_id FROM tournament_champions WHERE id = parent_id;
        ELSIF TG_TABLE_NAME = 'hafapass_event_snapshots' THEN
          -- A snapshot can serve multiple campaigns. Assign a campaign only when unambiguous.
          SELECT CASE WHEN count(*) = 1 THEN min(id) END,
                 CASE WHEN count(DISTINCT tournament_id) = 1 THEN min(tournament_id) END
          INTO campaign_id, season_id FROM host_campaigns
          WHERE hafapass_organizer_slug = record_data->>'organizer_slug'
             OR hafapass_tournament_organizer_slug = record_data->>'organizer_slug';
        END IF;

        IF season_id IS NULL AND parent_id IS NOT NULL AND TG_OP = 'DELETE' THEN
          -- A cascaded DELETE can run after its parent row has disappeared.
          SELECT tournament_id INTO season_id FROM audit_events
          WHERE operation_id IN (operation, tx_operation) AND after_json = '{}'::jsonb
            AND record_type = parent_type AND record_id = parent_id::text
          ORDER BY id DESC LIMIT 1;
        END IF;

        IF TG_TABLE_NAME IN ('teams', 'roster_entries', 'player_game_stats', 'games', 'tournament_champions') THEN
          linked_private := fd_audit_private_history(TG_ARGV[0], record_data->>'id');

          CASE TG_TABLE_NAME
            WHEN 'teams' THEN
              linked_private := linked_private
                OR fd_audit_bound_tournament(raw_old->>'tournament_id')
                OR fd_audit_bound_tournament(raw_new->>'tournament_id')
                OR (raw_old->>'hafapass_team_id') IS NOT NULL OR (raw_new->>'hafapass_team_id') IS NOT NULL;
              allowlist := ARRAY['id', 'tournament_id'];
            WHEN 'roster_entries' THEN
              linked_private := linked_private
                OR (raw_old->>'expected_hafapass_player_id') IS NOT NULL
                OR (raw_new->>'expected_hafapass_player_id') IS NOT NULL
                OR fd_audit_linked_team(raw_old->>'team_id') OR fd_audit_linked_team(raw_new->>'team_id');
              allowlist := ARRAY['id', 'team_id'];
            WHEN 'player_game_stats' THEN
              linked_private := linked_private
                OR fd_audit_linked_game(raw_old->>'game_id') OR fd_audit_linked_game(raw_new->>'game_id')
                OR fd_audit_linked_team(raw_old->>'team_id') OR fd_audit_linked_team(raw_new->>'team_id')
                OR fd_audit_linked_roster(raw_old->>'roster_entry_id') OR fd_audit_linked_roster(raw_new->>'roster_entry_id');
              allowlist := ARRAY['id', 'game_id', 'team_id', 'roster_entry_id'];
            WHEN 'games' THEN
              linked_private := linked_private
                OR fd_audit_bound_tournament(raw_old->>'tournament_id')
                OR fd_audit_bound_tournament(raw_new->>'tournament_id')
                OR fd_audit_linked_team(raw_old->>'home_team_id') OR fd_audit_linked_team(raw_new->>'home_team_id')
                OR fd_audit_linked_team(raw_old->>'away_team_id') OR fd_audit_linked_team(raw_new->>'away_team_id')
                OR coalesce(raw_old->'top_performer_entries_json' <> '[]', false)
                OR coalesce(raw_new->'top_performer_entries_json' <> '[]', false);
              allowlist := ARRAY['id', 'tournament_id', 'home_team_id', 'away_team_id', 'home_score', 'away_score',
                'official_winner_team_id'];
            WHEN 'tournament_champions' THEN
              linked_private := linked_private
                OR coalesce(fd_audit_linked_champion_for_provenance(raw_old, champion_old_unconfirmed), false)
                OR coalesce(fd_audit_linked_champion_for_provenance(raw_new, champion_new_unconfirmed), false)
                OR coalesce(raw_old->'mvp_entries_json' <> '[]', false)
                OR coalesce(raw_new->'mvp_entries_json' <> '[]', false);
              allowlist := ARRAY['id', 'tournament_id', 'year', 'recap_article_id', 'highlight_video_id', 'tournament_inferred_from_year'];
          END CASE;
        ELSIF TG_TABLE_NAME = 'hafapass_tournament_bindings' THEN
          linked_private := true;
          allowlist := binding_allowlist;
        ELSIF TG_TABLE_NAME = 'tournaments' AND TG_OP = 'UPDATE' AND raw_old->'year' IS DISTINCT FROM raw_new->'year' THEN
          PERFORM fd_audit_lock_scope('tournament', season_id, true);
          IF fd_audit_bound_tournament(record_data->>'id') THEN
            RAISE EXCEPTION 'Cannot change the archive year of a bound tournament';
          END IF;
        END IF;

        IF champion_assignment THEN
          allowlist := ARRAY['id', 'tournament_id', 'year', 'tournament_inferred_from_year'];
        END IF;

        linked_private := coalesce(linked_private, false);
        champion_assignment := coalesce(champion_assignment, false);
        protected_context := linked_private OR champion_assignment;
        IF protected_context THEN
          old_data := fd_audit_pick_keys(raw_old, allowlist);
          new_data := fd_audit_pick_keys(raw_new, allowlist);
          actor_name := NULL;
          actor_email := NULL;
          actor_label := initcap(actor_type);
          operation := tx_operation;
        ELSE
          old_data := fd_audit_redact(raw_old);
          new_data := fd_audit_redact(raw_new);
        END IF;
        record_data := CASE WHEN TG_OP = 'DELETE' THEN old_data ELSE new_data END;

        CASE TG_TABLE_NAME
          WHEN 'site_publications' THEN
            audit_area := 'site_mode';
            label := format('Site Mode v%s (%s)', record_data->>'version_number', record_data->>'mode');
          WHEN 'host_campaigns' THEN
            audit_area := 'campaigns';
            label := record_data->>'title';
            campaign_id := (record_data->>'id')::bigint;
            subject := 'campaign ' || label;
            IF TG_OP = 'UPDATE' AND old_data->>'status' <> 'archived' AND new_data->>'status' = 'archived' THEN
              audit_action := 'campaign_archived';
              verb := 'archived';
            END IF;
          WHEN 'games' THEN
            audit_area := 'results';
            label := 'Game #' || coalesce(record_data->>'game_number', record_data->>'id');
            subject := label;
            IF action_override IN ('score_recorded', 'score_corrected') THEN
              description := format('%s %s the result for %s', actor_label,
                CASE action_override WHEN 'score_corrected' THEN 'corrected' ELSE 'recorded' END, label);
            ELSIF TG_OP = 'UPDATE' AND (old_data->'home_score', old_data->'away_score')
                IS DISTINCT FROM (new_data->'home_score', new_data->'away_score') THEN
              audit_action := 'score_updated';
              description := format('%s updated %s score from %s-%s to %s-%s', actor_label, label,
                coalesce(old_data->>'home_score', '—'), coalesce(old_data->>'away_score', '—'),
                coalesce(new_data->>'home_score', '—'), coalesce(new_data->>'away_score', '—'));
            ELSIF TG_OP = 'UPDATE' AND old_data->>'status' IS DISTINCT FROM new_data->>'status' THEN
              description := format('%s changed %s status from %s to %s', actor_label, label,
                replace(old_data->>'status', '_', ' '), replace(new_data->>'status', '_', ' '));
            END IF;
          WHEN 'player_game_stats' THEN
            audit_area := 'results';
            IF linked_private THEN
              label := format('Player stat #%s (Game #%s)', record_data->>'id', record_data->>'game_id');
            ELSE
              label := format('%s (Game #%s)', record_data->>'player_name_snapshot', record_data->>'game_id');
            END IF;
          WHEN 'score_correction_requests' THEN
            audit_area := 'results';
            label := format('Correction request #%s (Game #%s)', record_data->>'id', record_data->>'game_id');
            IF TG_OP = 'UPDATE' AND old_data->>'status' IS DISTINCT FROM new_data->>'status'
              AND new_data->>'status' IN ('pending', 'approved', 'rejected') THEN
              verb := new_data->>'status';
              audit_action := 'correction_' || verb;
            END IF;
          WHEN 'tournaments' THEN
            audit_area := 'schedule';
            label := coalesce(nullif(record_data->>'name', ''), 'Tournament #' || (record_data->>'id'));
          WHEN 'hafapass_tournament_bindings' THEN
            audit_area := 'schedule';
            label := 'HafaPass binding #' || (record_data->>'id');
          WHEN 'divisions' THEN
            audit_area := 'schedule';
            label := coalesce(nullif(record_data->>'name', ''), 'Division #' || (record_data->>'id'));
          WHEN 'teams' THEN
            audit_area := 'schedule';
            label := coalesce(nullif(record_data->>'display_name', ''), 'Team #' || (record_data->>'id'));
          WHEN 'roster_entries' THEN
            audit_area := 'schedule';
            IF linked_private THEN
              label := 'Roster entry #' || (record_data->>'id');
            ELSE
              label := coalesce(nullif(record_data->>'name', ''), 'Roster entry #' || (record_data->>'id'));
            END IF;
          WHEN 'class_cohorts' THEN
            audit_area := 'schedule';
            label := coalesce(nullif(record_data->>'display_name', ''), 'Class cohort #' || (record_data->>'id'));
          WHEN 'team_class_memberships' THEN
            audit_area := 'schedule';
            label := 'Team class membership #' || (record_data->>'id');
          WHEN 'standings' THEN
            audit_area := 'schedule';
            label := 'Standing #' || (record_data->>'id');
          WHEN 'tournament_champions' THEN
            audit_area := 'history';
            label := coalesce(nullif(record_data->>'champion_label', ''), 'Tournament champion #' || (record_data->>'id'));
          WHEN 'tournament_champion_credits' THEN
            audit_area := 'history';
            label := 'Champion credit #' || (record_data->>'id');
          WHEN 'game_day_notes' THEN
            audit_area := 'content';
            label := coalesce('Game-day notes for ' || (record_data->>'date'), 'Game-day notes #' || (record_data->>'id'));
          WHEN 'tournament_updates' THEN
            audit_area := 'content';
            label := record_data->>'title';
          WHEN 'tournament_alerts' THEN
            audit_area := 'content';
            label := coalesce(nullif(record_data->>'title', ''), 'Tournament alert #' || (record_data->>'id'));
          WHEN 'article_links' THEN
            audit_area := 'content';
            label := coalesce(nullif(record_data->>'title', ''), 'Article #' || (record_data->>'id'));
          WHEN 'media_assets' THEN
            audit_area := 'content';
            label := coalesce(nullif(record_data->>'title', ''), 'Media asset #' || (record_data->>'id'));
          WHEN 'sponsors' THEN
            audit_area := 'content';
            label := coalesce(nullif(record_data->>'name', ''), 'Sponsor #' || (record_data->>'id'));
          WHEN 'prediction_polls' THEN
            audit_area := 'content';
            label := coalesce(nullif(record_data->>'question', ''), 'Prediction poll #' || (record_data->>'id'));
          WHEN 'prediction_votes' THEN
            audit_area := 'content';
            label := 'Prediction vote #' || (record_data->>'id');
          WHEN 'content_ingest_items' THEN
            audit_area := 'content';
            label := coalesce(nullif(record_data->>'title', ''), 'Content ingest item #' || (record_data->>'id'));
          WHEN 'hafapass_event_snapshots' THEN
            audit_area := 'campaigns';
            label := coalesce('HafaPass snapshot for ' || nullif(record_data->>'organizer_slug', ''), 'HafaPass snapshot #' || (record_data->>'id'));
          WHEN 'campaign_events' THEN
            audit_area := 'campaigns';
            label := coalesce(nullif(record_data->>'title', ''), 'Campaign event #' || (record_data->>'id'));
          WHEN 'campaign_posts' THEN
            audit_area := 'campaigns';
            label := coalesce(nullif(record_data->>'title', ''), 'Campaign post #' || (record_data->>'id'));
          WHEN 'budget_lines' THEN
            audit_area := 'finance';
            label := coalesce(nullif(record_data->>'category', ''), 'Budget line #' || (record_data->>'id'));
          WHEN 'pledges' THEN
            audit_area := 'finance';
            label := coalesce(nullif(record_data->>'donor_name', ''), 'Pledge #' || (record_data->>'id'));
          WHEN 'ledger_entries' THEN
            audit_area := 'finance';
            label := 'Ledger entry #' || (record_data->>'id');
          WHEN 'pending_receipt_uploads' THEN
            audit_area := 'finance';
            label := 'Receipt upload #' || (record_data->>'id');
          WHEN 'permission_grants' THEN
            audit_area := 'access';
            label := format('%s · %s', record_data->>'email', replace(record_data->>'capability', '_', ' '));
            IF record_data->>'scope_type' = 'tournament' THEN
              season_id := (record_data->>'scope_id')::bigint;
            ELSIF record_data->>'scope_type' = 'campaign' THEN
              campaign_id := (record_data->>'scope_id')::bigint;
            END IF;
          ELSE
            audit_area := 'access';
            label := record_data->>'email';
            IF TG_TABLE_NAME = 'campaign_memberships' THEN
              SELECT email INTO label FROM users WHERE id = (record_data->>'user_id')::bigint;
            END IF;
            label := coalesce(label, TG_ARGV[0] || ' #' || (record_data->>'id'));
            subject := 'access for ' || label;
        END CASE;

        label := coalesce(nullif(label, ''), TG_ARGV[0] || ' #' || (record_data->>'id'));
        subject := coalesce(subject, label);

        IF season_id IS NULL AND campaign_id IS NOT NULL THEN
          SELECT tournament_id INTO season_id FROM host_campaigns WHERE id = campaign_id;
        END IF;

        IF TG_OP = 'UPDATE' AND NOT protected_context THEN
          new_data := fd_audit_redact_changes(raw_old, raw_new, old_data, new_data);
        END IF;

        INSERT INTO audit_events (
          operation_id, actor_type, actor_id, actor_name, actor_email, actor_role,
          area, action, record_type, record_id, record_label, tournament_id, host_campaign_id,
          summary, before_json, after_json, reason, request_id, http_method, route_path, ip_address, metadata_json
        ) VALUES (
          operation,
          actor_type, actor_id, actor_name, actor_email,
          CASE WHEN NOT protected_context THEN nullif(current_setting('app.audit_actor_role', true), '') END,
          audit_area, coalesce(action_override, audit_action),
          TG_ARGV[0], record_data->>'id', label, season_id, campaign_id,
          coalesce(description, format('%s %s %s', actor_label, verb, subject)),
          old_data, new_data,
          CASE WHEN NOT protected_context THEN fd_audit_redact(to_jsonb(nullif(current_setting('app.audit_reason', true), ''))) #>> '{}' END,
          CASE WHEN NOT protected_context THEN event_request_id END,
          CASE WHEN NOT protected_context THEN nullif(current_setting('app.audit_http_method', true), '') END,
          CASE WHEN NOT protected_context THEN fd_audit_redact(to_jsonb(nullif(current_setting('app.audit_route_path', true), ''))) #>> '{}' END,
          CASE WHEN NOT protected_context THEN event_ip_address END,
          CASE WHEN linked_private THEN '{"linked_private":true}'::jsonb ELSE '{}'::jsonb END
        );
        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;
        RETURN NULL;
      END;
      $$;
    SQL
  end
end
