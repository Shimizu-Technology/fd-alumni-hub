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
      tournament_hafapass_bindings: "TournamentHafapassBinding",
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

    def self.install!(connection = ActiveRecord::Base.connection, version: nil)
      return unless connection.table_exists?(:audit_events)

      connection.transaction do
        resolved_version = resolve_version(connection, version)
        connection.execute(REDACT_SQL)
        connection.execute(REDACT_CHANGES_SQL)
        connection.execute(PICK_KEYS_SQL)
        connection.execute(resolved_version >= 9 ? CAPTURE_SQL : CAPTURE_SQL_V8)
        # Blocks accidental app-level UPDATE, DELETE, and TRUNCATE.
        # Full tamper resistance against DBA-level DDL requires a non-owner runtime DB role.
        connection.execute(<<~SQL)
          CREATE OR REPLACE FUNCTION fd_audit_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN
            RAISE EXCEPTION '% is append-only and cannot be modified or deleted', TG_TABLE_NAME;
          END;
          $$;
        SQL

        %i[audit_events audit_checkpoints].each do |table|
          next unless connection.table_exists?(table)

          connection.execute(<<~SQL)
            DROP TRIGGER IF EXISTS fd_audit_immutable ON #{table};
            CREATE TRIGGER fd_audit_immutable BEFORE UPDATE OR DELETE ON #{table}
              FOR EACH ROW EXECUTE FUNCTION fd_audit_immutable();
            DROP TRIGGER IF EXISTS fd_audit_immutable_truncate ON #{table};
            CREATE TRIGGER fd_audit_immutable_truncate BEFORE TRUNCATE ON #{table}
              FOR EACH STATEMENT EXECUTE FUNCTION fd_audit_immutable();
          SQL
        end

        RECORD_TYPES.each do |table, record_type|
          next unless connection.table_exists?(table)

          connection.execute("DROP TRIGGER IF EXISTS fd_audit_capture ON #{table}")
          connection.execute("DROP TRIGGER IF EXISTS fd_audit_capture_delete ON #{table}")
          next if resolved_version == 2 && !ORIGINAL_TABLES.include?(table)

          connection.execute(<<~SQL)
            CREATE TRIGGER fd_audit_capture AFTER INSERT OR UPDATE ON #{table}
              FOR EACH ROW EXECUTE FUNCTION fd_audit_capture(#{connection.quote(record_type)});
            CREATE TRIGGER fd_audit_capture_delete BEFORE DELETE ON #{table}
              FOR EACH ROW EXECUTE FUNCTION fd_audit_capture(#{connection.quote(record_type)});
          SQL
        end
      end
    end

    def self.resolve_version(connection, explicit_version)
      return 2 unless connection.table_exists?(:audit_checkpoints)
      return explicit_version.to_i if explicit_version
      return 8 unless connection.table_exists?(:tournament_hafapass_bindings)

      TRIGGER_VERSION
    end
    private_class_method :resolve_version

    def self.uninstall!(connection)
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

    CAPTURE_SQL = <<~SQL.freeze
      CREATE OR REPLACE FUNCTION fd_audit_capture() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE
        raw_old jsonb := '{}';
        raw_new jsonb := '{}';
        old_data jsonb := '{}';
        new_data jsonb := '{}';
        record_data jsonb;
        ignored_columns text[] := ARRAY['updated_at', 'lock_version'];
        binding_diff_columns text[] := ARRAY[
          'tournament_id', 'external_event_id', 'sync_enabled', 'outage_masked_at', 'archived_at'
        ];
        binding_allowlist text[] := ARRAY[
          'id', 'tournament_id', 'external_event_id', 'sync_enabled',
          'outage_masked_at', 'archived_at', 'created_at', 'updated_at'
        ];
        roster_allowlist text[] := ARRAY[
          'id', 'team_id', 'external_player_id', 'active', 'sort_order',
          'source_status', 'source_revision', 'clearance_status',
          'publication_hold', 'publication_status', 'published_at', 'published_by_id',
          'erased_at', 'mapping_conflict', 'created_at', 'updated_at'
        ];
        stat_allowlist text[] := ARRAY[
          'id', 'game_id', 'roster_entry_id', 'team_id',
          'points', 'rebounds', 'assists', 'steals', 'blocks',
          'three_pointers_made', 'fouls', 'minutes',
          'created_at', 'updated_at'
        ];
        linked_private boolean := false;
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
        IF TG_OP <> 'INSERT' THEN
          raw_old := to_jsonb(OLD);
        END IF;
        IF TG_OP <> 'DELETE' THEN
          raw_new := to_jsonb(NEW);
        END IF;

        IF TG_TABLE_NAME = 'hafapass_event_snapshots' THEN
          ignored_columns := ignored_columns || ARRAY['refreshing_until', 'fetched_at', 'last_error_at'];
        END IF;

        IF TG_TABLE_NAME = 'tournament_hafapass_bindings' THEN
          IF TG_OP = 'UPDATE' AND
            fd_audit_pick_keys(raw_old, binding_diff_columns) = fd_audit_pick_keys(raw_new, binding_diff_columns) THEN
            RETURN NULL;
          END IF;
        ELSIF TG_OP = 'UPDATE' AND raw_old - ignored_columns = raw_new - ignored_columns THEN
          RETURN NULL;
        END IF;

        IF TG_TABLE_NAME = 'tournament_hafapass_bindings' THEN
          IF TG_OP <> 'INSERT' THEN
            old_data := fd_audit_redact(fd_audit_pick_keys(raw_old, binding_allowlist));
          END IF;
          IF TG_OP <> 'DELETE' THEN
            new_data := fd_audit_redact(fd_audit_pick_keys(raw_new, binding_allowlist));
          END IF;
        ELSE
          IF TG_OP <> 'INSERT' THEN
            old_data := fd_audit_redact(raw_old);
          END IF;
          IF TG_OP <> 'DELETE' THEN
            new_data := fd_audit_redact(raw_new);
          END IF;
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

        IF TG_TABLE_NAME = 'roster_entries' THEN
          linked_private :=
            (TG_OP <> 'INSERT' AND nullif(raw_old->>'external_player_id', '') IS NOT NULL)
            OR (TG_OP <> 'DELETE' AND nullif(raw_new->>'external_player_id', '') IS NOT NULL)
            OR (season_id IS NOT NULL AND EXISTS (
              SELECT 1 FROM tournament_hafapass_bindings b WHERE b.tournament_id = season_id
            ))
            OR EXISTS (
              SELECT 1
              FROM teams t
              LEFT JOIN tournament_hafapass_bindings b ON b.tournament_id = t.tournament_id
              WHERE t.id IN (
                CASE WHEN TG_OP <> 'INSERT' THEN (raw_old->>'team_id')::bigint END,
                CASE WHEN TG_OP <> 'DELETE' THEN (raw_new->>'team_id')::bigint END
              )
              AND (t.external_team_id IS NOT NULL OR b.id IS NOT NULL)
            )
            OR (TG_OP = 'DELETE' AND EXISTS (
              SELECT 1 FROM audit_events ae
              WHERE ae.operation_id = operation
                AND ae.after_json = '{}'::jsonb
                AND ae.record_type = 'Team'
                AND ae.record_id = (raw_old->>'team_id')
                AND (
                  nullif(ae.before_json->>'external_team_id', '') IS NOT NULL
                  OR (ae.tournament_id IS NOT NULL AND EXISTS (
                    SELECT 1 FROM tournament_hafapass_bindings b WHERE b.tournament_id = ae.tournament_id
                  ))
                )
            ));

          IF linked_private THEN
            old_data := CASE WHEN TG_OP <> 'INSERT' THEN fd_audit_redact(fd_audit_pick_keys(raw_old, roster_allowlist)) ELSE '{}'::jsonb END;
            new_data := CASE WHEN TG_OP <> 'DELETE' THEN fd_audit_redact(fd_audit_pick_keys(raw_new, roster_allowlist)) ELSE '{}'::jsonb END;
            record_data := CASE WHEN TG_OP = 'DELETE' THEN old_data ELSE new_data END;
          END IF;
        ELSIF TG_TABLE_NAME = 'player_game_stats' THEN
          linked_private :=
            (season_id IS NOT NULL AND EXISTS (
              SELECT 1 FROM tournament_hafapass_bindings b WHERE b.tournament_id = season_id
            ))
            OR EXISTS (
              SELECT 1
              FROM roster_entries r
              JOIN teams t ON t.id = r.team_id
              LEFT JOIN tournament_hafapass_bindings b ON b.tournament_id = t.tournament_id
              WHERE r.id IN (
                CASE WHEN TG_OP <> 'INSERT' THEN (raw_old->>'roster_entry_id')::bigint END,
                CASE WHEN TG_OP <> 'DELETE' THEN (raw_new->>'roster_entry_id')::bigint END
              )
              AND (r.external_player_id IS NOT NULL OR t.external_team_id IS NOT NULL OR b.id IS NOT NULL)
            )
            OR EXISTS (
              SELECT 1
              FROM teams t
              LEFT JOIN tournament_hafapass_bindings b ON b.tournament_id = t.tournament_id
              WHERE t.id IN (
                CASE WHEN TG_OP <> 'INSERT' THEN (raw_old->>'team_id')::bigint END,
                CASE WHEN TG_OP <> 'DELETE' THEN (raw_new->>'team_id')::bigint END
              )
              AND (t.external_team_id IS NOT NULL OR b.id IS NOT NULL)
            )
            OR EXISTS (
              SELECT 1
              FROM games g
              JOIN tournament_hafapass_bindings b ON b.tournament_id = g.tournament_id
              WHERE g.id IN (
                CASE WHEN TG_OP <> 'INSERT' THEN (raw_old->>'game_id')::bigint END,
                CASE WHEN TG_OP <> 'DELETE' THEN (raw_new->>'game_id')::bigint END
              )
            )
            OR (TG_OP = 'DELETE' AND EXISTS (
              SELECT 1 FROM audit_events ae
              WHERE ae.operation_id = operation
                AND ae.after_json = '{}'::jsonb
                AND (
                  (ae.record_type = 'Team' AND ae.record_id = (raw_old->>'team_id') AND (
                    nullif(ae.before_json->>'external_team_id', '') IS NOT NULL
                    OR (ae.tournament_id IS NOT NULL AND EXISTS (
                      SELECT 1 FROM tournament_hafapass_bindings b WHERE b.tournament_id = ae.tournament_id
                    ))
                  ))
                  OR (ae.record_type = 'Game' AND ae.record_id = (raw_old->>'game_id') AND
                    ae.tournament_id IS NOT NULL AND EXISTS (
                      SELECT 1 FROM tournament_hafapass_bindings b WHERE b.tournament_id = ae.tournament_id
                    ))
                )
            ));

          IF linked_private THEN
            old_data := CASE WHEN TG_OP <> 'INSERT' THEN fd_audit_redact(fd_audit_pick_keys(raw_old, stat_allowlist)) ELSE '{}'::jsonb END;
            new_data := CASE WHEN TG_OP <> 'DELETE' THEN fd_audit_redact(fd_audit_pick_keys(raw_new, stat_allowlist)) ELSE '{}'::jsonb END;
            record_data := CASE WHEN TG_OP = 'DELETE' THEN old_data ELSE new_data END;
          END IF;
        ELSIF TG_TABLE_NAME = 'games' THEN
          linked_private :=
            EXISTS (
              SELECT 1
              FROM tournament_hafapass_bindings b
              WHERE b.tournament_id IN (
                CASE WHEN TG_OP <> 'INSERT' THEN (raw_old->>'tournament_id')::bigint END,
                CASE WHEN TG_OP <> 'DELETE' THEN (raw_new->>'tournament_id')::bigint END
              )
            )
            OR EXISTS (
              SELECT 1
              FROM teams t
              WHERE t.id IN (
                CASE WHEN TG_OP <> 'INSERT' THEN (raw_old->>'home_team_id')::bigint END,
                CASE WHEN TG_OP <> 'INSERT' THEN (raw_old->>'away_team_id')::bigint END,
                CASE WHEN TG_OP <> 'DELETE' THEN (raw_new->>'home_team_id')::bigint END,
                CASE WHEN TG_OP <> 'DELETE' THEN (raw_new->>'away_team_id')::bigint END
              )
              AND t.external_team_id IS NOT NULL
            );

          IF linked_private THEN
            old_data := old_data - ARRAY['top_performers_json', 'top_performer_entries_json'];
            new_data := new_data - ARRAY['top_performers_json', 'top_performer_entries_json'];
            record_data := CASE WHEN TG_OP = 'DELETE' THEN old_data ELSE new_data END;
          END IF;
        ELSIF TG_TABLE_NAME = 'tournament_champions' THEN
          linked_private :=
            (TG_OP <> 'INSERT' AND (
              ((raw_old->>'tournament_id') IS NOT NULL AND EXISTS (
                SELECT 1 FROM tournament_hafapass_bindings b
                WHERE b.tournament_id = (raw_old->>'tournament_id')::bigint
              ))
              OR ((raw_old->>'tournament_id') IS NULL AND (raw_old->>'year') IS NOT NULL AND EXISTS (
                SELECT 1 FROM tournaments t
                JOIN tournament_hafapass_bindings b ON b.tournament_id = t.id
                WHERE t.year = (raw_old->>'year')::integer
              ))
            ))
            OR (TG_OP <> 'DELETE' AND (
              ((raw_new->>'tournament_id') IS NOT NULL AND EXISTS (
                SELECT 1 FROM tournament_hafapass_bindings b
                WHERE b.tournament_id = (raw_new->>'tournament_id')::bigint
              ))
              OR ((raw_new->>'tournament_id') IS NULL AND (raw_new->>'year') IS NOT NULL AND EXISTS (
                SELECT 1 FROM tournaments t
                JOIN tournament_hafapass_bindings b ON b.tournament_id = t.id
                WHERE t.year = (raw_new->>'year')::integer
              ))
            ));

          IF linked_private THEN
            old_data := old_data - ARRAY['mvp_name', 'mvp_note', 'mvp_entries_json', 'notes'];
            new_data := new_data - ARRAY['mvp_name', 'mvp_note', 'mvp_entries_json', 'notes'];
            record_data := CASE WHEN TG_OP = 'DELETE' THEN old_data ELSE new_data END;
          END IF;
        END IF;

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
            IF linked_private THEN
              label := format('Player stat #%s (Game #%s)', record_data->>'id', record_data->>'game_id');
            ELSE
              label := format('%s (Game #%s)', record_data->>'player_name_snapshot', record_data->>'game_id');
            END IF;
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
          WHEN 'tournament_hafapass_bindings' THEN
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

        IF TG_OP = 'UPDATE' THEN
          new_data := fd_audit_redact_changes(raw_old, raw_new, old_data, new_data);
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
  end
end
