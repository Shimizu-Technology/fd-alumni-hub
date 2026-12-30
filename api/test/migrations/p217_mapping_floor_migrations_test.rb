require "test_helper"
require_relative "../support/p217_migration_schema"
require Rails.root.join("db/migrate/20261206002000_stage_hafapass_mapping_identities_and_highlights")
require Rails.root.join("db/migrate/20261206002100_backfill_unbound_tournament_publication_policy")
require Rails.root.join("db/migrate/20261206002110_index_hafapass_team_mapping")
require Rails.root.join("db/migrate/20261206002120_index_hafapass_roster_mapping")

class P217MappingFloorMigrationsTest < ActiveSupport::TestCase
  test "backfill and data rollback match historical visibility and preserve later explicit settings" do
    completed = season("Completed", status: "completed")
    published = season("Published", schedule_published_at: Time.current)
    upcoming = season("Upcoming")
    bound = season("Bound", status: "completed")
    later = season("Later explicit", status: "completed")
    later_private = season("Later explicit private", status: "completed")
    existing_explicit = season("Existing explicit", status: "completed")
    existing_explicit.update_columns(roster_publication_policy: "private")
    HafapassTournamentBinding.create!(tournament: bound, external_event_id: "p217-policy-fixture")
    players = [ completed, bound ].map do |tournament|
      tournament.teams.create!(class_year_label: "2020", display_name: "Team").roster_entries.create!(name: "Synthetic")
    end

    assert completed.publicly_visible_schedule?
    assert published.publicly_visible_schedule?
    refute upcoming.publicly_visible_schedule?
    [ completed, published, upcoming, bound ].each { |tournament| assert_equal "private", tournament.roster_publication_policy }

    migrate(BackfillUnboundTournamentPublicationPolicy, :up)
    [ completed, published, later, later_private ].each { |tournament| assert_equal "legacy_public", tournament.reload.roster_publication_policy }
    [ upcoming, bound, existing_explicit ].each { |tournament| assert_equal "private", tournament.reload.roster_publication_policy }
    players.each do |player|
      assert player.reload.publication_hold?
      assert_equal "private", player.publication_status
      assert_nil player.published_at
    end

    later.update!(roster_publication_policy: "legacy_public")
    later_private.update!(roster_publication_policy: "private")
    migrate(BackfillUnboundTournamentPublicationPolicy, :down)
    assert_equal "private", completed.reload.roster_publication_policy
    assert_equal "private", published.reload.roster_publication_policy
    assert_equal "legacy_public", later.reload.roster_publication_policy
    assert_equal "private", later_private.reload.roster_publication_policy
    assert completed.publicly_visible_schedule?
    assert published.publicly_visible_schedule?

    migrate(BackfillUnboundTournamentPublicationPolicy, :up)
    assert_equal "legacy_public", completed.reload.roster_publication_policy
    assert_equal "private", later_private.reload.roster_publication_policy
  end

  test "ordinary migrations own the version ledger and retain both valid legacy and scoped indexes" do
    db = ActiveRecord::Base.connection
    refute File.exist?(Rails.root.join("db/post_deploy_migrate"))
    refute_includes db.select_values("SELECT version FROM schema_migrations"), "20261206002300"
    assert_equal "FD audit capture v9", db.select_value("SELECT obj_description('fd_audit_capture()'::regprocedure, 'pg_proc')")
    assert_equal 9, db.select_value("SELECT version FROM audit_capture_v9_floor")

    [ IndexHafapassTeamMapping, IndexHafapassRosterMapping ].each { |migration| migrate(migration, :up) }
    checks = db.select_values(<<~SQL)
      SELECT conname FROM pg_constraint
      WHERE NOT convalidated AND conrelid IN (
        'tournaments'::regclass, 'teams'::regclass, 'roster_entries'::regclass, 'games'::regclass, 'tournament_champions'::regclass
      )
    SQL
    assert_empty checks

    db.transaction(requires_new: true) do
      migrate(IndexHafapassRosterMapping, :down)
      refute db.index_exists?(:roster_entries, name: "index_roster_entries_on_team_and_lower_name_unlinked")
      assert db.index_exists?(:roster_entries, name: "index_roster_entries_on_team_and_lower_name")
      raise ActiveRecord::Rollback
    end

    db.transaction(requires_new: true) do
      db.remove_index :teams, name: "index_teams_on_tournament_and_display_name"
      error = assert_raises(ActiveRecord::MigrationError) { migrate(IndexHafapassTeamMapping, :down) }
      assert_includes error.message, "index_teams_on_tournament_and_display_name"
      db.add_index :teams, [ :tournament_id, :display_name ], name: "index_teams_on_tournament_and_display_name"
      assert_raises(ActiveRecord::MigrationError) { migrate(IndexHafapassTeamMapping, :down) }
      assert db.index_exists?(:teams, name: "index_teams_on_tournament_and_display_name_unlinked")
      raise ActiveRecord::Rollback
    end

    db.transaction(requires_new: true) do
      db.remove_index :roster_entries, name: "index_roster_entries_on_team_and_lower_name"
      db.add_index :roster_entries, [ :team_id, :name ], unique: true, name: "index_roster_entries_on_team_and_lower_name"
      assert_raises(ActiveRecord::MigrationError) { migrate(IndexHafapassRosterMapping, :down) }
      assert db.index_exists?(:roster_entries, name: "index_roster_entries_on_team_and_lower_name_unlinked")
      raise ActiveRecord::Rollback
    end
  end

  test "ordinary schema load checks the floor before writing an expanded database" do
    require "rake"
    Rails.application.load_tasks unless Rake::Task.task_defined?("audit:require_unexpanded_schema_load")
    guard = "audit:require_unexpanded_schema_load"
    assert_includes Rake::Task["db:schema:load"].prerequisites, guard

    _stdout, stderr = capture_io do
      assert_raises(SystemExit) { Rake::Task[guard].execute }
    end
    assert_includes stderr, "Refusing db:schema:load into an expanded database"
  end

  test "binding blocks schema downgrade and v8 capture cannot append a linked image" do
    tournament = season("Bound")
    team = tournament.teams.create!(class_year_label: "2020", display_name: "Synthetic team")
    HafapassTournamentBinding.create!(tournament: tournament, external_event_id: "p217-migration-fixture")
    db = ActiveRecord::Base.connection
    db.transaction(requires_new: true) do
      assert_raises(ActiveRecord::IrreversibleMigration) { migrate(StageHafapassMappingIdentitiesAndHighlights, :down) }
      assert_raises(ActiveRecord::MigrationError) { Audit::DatabaseTriggers.install!(db, version: 8) }
      raise ActiveRecord::Rollback
    end

    db.transaction(requires_new: true) do
      # Emulate only the old installer's function replacement, leaving the independent guard in place.
      db.execute(Audit::DatabaseTriggers::CAPTURE_SQL_V8)
      error = assert_raises(ActiveRecord::StatementInvalid) do
        team.roster_entries.create!(name: "Synthetic ordinary value")
      end
      assert_includes error.message, "Database requires audit capture v9"
      raise ActiveRecord::Rollback
    end

    player = team.roster_entries.create!(name: "Synthetic ordinary value")
    event = AuditEvent.last
    assert_equal({ "id" => player.id, "team_id" => team.id }, event.after_json)
  end

  test "late legacy bundled champion write blocks binding until reconciled, while preserving staff confirmations" do
    db = ActiveRecord::Base.connection
    staff = User.create!(email: "provenance-staff@example.test", first_name: "Pat", last_name: "Staff", role: "admin")
    earliest = season("Synthetic 2024 Earliest", year: 2024, start_date: Date.new(2024, 4, 1), end_date: Date.new(2024, 4, 5))
    later = season("Synthetic 2024 Bound", year: 2024, start_date: Date.new(2024, 7, 1), end_date: Date.new(2024, 7, 5))
    third = season("Synthetic 2024 Third", year: 2024, start_date: Date.new(2024, 9, 1), end_date: Date.new(2024, 9, 5))

    # Simulate a pre-p2.17 importer inserting a bundled row after the one-time backfill (column defaults to false).
    late_id = db.select_value(<<~SQL)
      INSERT INTO tournament_champions (tournament_id, year, slug, champion_label, source, mvp_name, mvp_note, created_at, updated_at)
      VALUES (#{earliest.id}, 2024, '2024-maroon', 'Class of 2020', 'GSPN / WhatsApp confirmation',
        'Synthetic Late MVP', 'Synthetic Late Note', now(), now()) RETURNING id
    SQL
    late = TournamentChampion.find(late_id)
    refute late.tournament_inferred_from_year?

    # Binding another 2024 edition fails closed until the unreconciled bundled row is drained and reconciled.
    error = assert_raises(ActiveRecord::StatementInvalid) do
      db.transaction(requires_new: true) do
        HafapassTournamentBinding.create!(tournament: later, external_event_id: "synthetic-blocked-2024")
      end
    end
    assert_includes error.message, "Unreconciled bundled archive champion for year 2024"

    # Idempotent reconciliation marks the late legacy row inferred without disturbing confirmed rows.
    require "rake"
    Rails.application.load_tasks unless Rake::Task.task_defined?("audit:reconcile_champion_provenance")
    stdout, _stderr = capture_io { Rake::Task["audit:reconcile_champion_provenance"].execute }
    assert_equal({ "reconciled" => 1 }, JSON.parse(stdout))
    refute_includes stdout, "Synthetic Late"
    assert late.reload.tournament_inferred_from_year?
    assert_equal({ reconciled: 0 }, Audit::ChampionProvenance.reconcile!)

    # System, anonymous, and absent-actor-ID true->false transitions are NEVER trusted as confirmations.
    Audit::Context.with(actor: nil) { late.update!(tournament_inferred_from_year: false) }
    refute late.reload.tournament_inferred_from_year?
    assert Audit::ChampionProvenance.unconfirmed_bundled?(late)
    error = assert_raises(ActiveRecord::StatementInvalid) do
      db.transaction(requires_new: true) do
        HafapassTournamentBinding.create!(tournament: later, external_event_id: "synthetic-blocked-system-clear-2024")
      end
    end
    assert_includes error.message, "Unreconciled bundled archive champion for year 2024"
    assert_equal({ reconciled: 1 }, Audit::ChampionProvenance.reconcile!)
    assert late.reload.tournament_inferred_from_year?

    Audit::Context.with(actor_type: "anonymous") { late.update!(tournament_inferred_from_year: false) }
    assert Audit::ChampionProvenance.unconfirmed_bundled?(late)
    assert_equal({ reconciled: 1 }, Audit::ChampionProvenance.reconcile!)
    assert late.reload.tournament_inferred_from_year?

    # Spoofed user actor_type without a valid actor_id (and spoofed action_override) fails closed.
    db.transaction(requires_new: true) do
      db.execute(<<~SQL)
        SELECT set_config('app.audit_actor_type', 'user', true),
               set_config('app.audit_actor_id', '', true),
               set_config('app.audit_action_override', 'tournament_confirmed', true);
      SQL
      db.execute("UPDATE tournament_champions SET tournament_inferred_from_year = false WHERE id = #{late.id}")
    end
    spoof_event = AuditEvent.where(record_type: "TournamentChampion", record_id: late.id).order(:id).last!
    assert_equal [ "system", nil, "update" ], [ spoof_event.actor_type, spoof_event.actor_id, spoof_event.action ]
    assert Audit::ChampionProvenance.unconfirmed_bundled?(late)
    assert_equal({ reconciled: 1 }, Audit::ChampionProvenance.reconcile!)
    assert late.reload.tournament_inferred_from_year?

    # Even a pre-existing historical audit event row with actor_type='user' and NULL actor_id is never trusted.
    db.execute(<<~SQL)
      INSERT INTO audit_events (
        operation_id, actor_type, actor_id, area, action, record_type, record_id, record_label,
        tournament_id, summary, before_json, after_json, metadata_json
      ) VALUES (
        'synthetic-absent-actor-id', 'user', NULL, 'history', 'update', 'TournamentChampion', '#{late.id}',
        'Tournament champion ##{late.id}', #{earliest.id}, 'User updated Tournament champion ##{late.id}',
        '{"id":#{late.id},"tournament_id":#{earliest.id},"year":2024,"tournament_inferred_from_year":true}'::jsonb,
        '{"id":#{late.id},"tournament_id":#{earliest.id},"year":2024,"tournament_inferred_from_year":false}'::jsonb,
        '{}'::jsonb
      )
    SQL
    late.update_columns(tournament_inferred_from_year: false)
    assert Audit::ChampionProvenance.unconfirmed_bundled?(late)
    assert_equal({ reconciled: 1 }, Audit::ChampionProvenance.reconcile!)
    assert late.reload.tournament_inferred_from_year?

    # Explicitly confirming the same season with trusted staff attribution clears inferred provenance and survives re-reconciliation.
    Audit::Context.with(actor: staff) do
      late.confirm_tournament_association
      late.save!
    end
    refute late.reload.tournament_inferred_from_year?
    assert_equal({ reconciled: 0 }, Audit::ChampionProvenance.reconcile!)
    refute late.reload.tournament_inferred_from_year?

    # Distinct-season staff reassignment with trusted user attribution is also positively confirmed and survives re-reconciliation.
    Audit::Context.with(actor: staff) { late.update!(tournament: third) }
    refute late.reload.tournament_inferred_from_year?
    assert_equal third.id, late.tournament_id
    assert_equal({ reconciled: 0 }, Audit::ChampionProvenance.reconcile!)
    refute Audit::ChampionProvenance.unconfirmed_bundled?(late)

    # Return to earliest via staff reassignment so subsequent checks exercise same-year unbound confirmation.
    Audit::Context.with(actor: staff) { late.update!(tournament: earliest) }
    refute late.reload.tournament_inferred_from_year?
    assert_equal({ reconciled: 0 }, Audit::ChampionProvenance.reconcile!)

    # A positively confirmed unbound champion does not block binding another edition of the same year.
    db.transaction(requires_new: true) do
      HafapassTournamentBinding.create!(tournament: later, external_event_id: "synthetic-confirmed-allows-bind-2024")
      late.update!(notes: "Synthetic confirmed unbound note")
      confirmed_event = AuditEvent.where(record_type: "TournamentChampion", record_id: late.id, action: "update").order(:id).last!
      assert_equal({}, confirmed_event.metadata_json)
      assert_equal "Synthetic confirmed unbound note", confirmed_event.after_json["notes"]
      raise ActiveRecord::Rollback
    end
    late.reload

    # Re-marking inferred=true followed by a system clear invalidates the earlier confirmation and fails closed.
    Audit::Context.with(actor: nil) { late.update!(tournament_inferred_from_year: true) }
    Audit::Context.with(actor: nil) { late.update!(tournament_inferred_from_year: false) }
    assert Audit::ChampionProvenance.unconfirmed_bundled?(late)
    assert_equal({ reconciled: 1 }, Audit::ChampionProvenance.reconcile!)
    assert late.reload.tournament_inferred_from_year?

    # Re-confirm via staff, then verify a late legacy overwrite of tournament_id by system invalidates the confirmation.
    Audit::Context.with(actor: staff) do
      late.confirm_tournament_association
      late.save!
    end
    refute Audit::ChampionProvenance.unconfirmed_bundled?(late)

    # A late legacy overwrite of tournament_id by system invalidates the old confirmation and fails closed.
    db.execute("UPDATE tournament_champions SET tournament_id = #{third.id} WHERE id = #{late.id}")
    error = assert_raises(ActiveRecord::StatementInvalid) do
      db.transaction(requires_new: true) do
        HafapassTournamentBinding.create!(tournament: later, external_event_id: "synthetic-blocked-overwrite-2024")
      end
    end
    assert_includes error.message, "Unreconciled bundled archive champion for year 2024"

    assert_equal({ reconciled: 1 }, Audit::ChampionProvenance.reconcile!)
    assert late.reload.tournament_inferred_from_year?

    # Once reconciled, binding succeeds and subsequent edits audit privately (conservative year-wide privacy).
    HafapassTournamentBinding.create!(tournament: later, external_event_id: "synthetic-reconciled-2024")
    late.update!(notes: "Synthetic edit after bind")
    event = AuditEvent.where(record_type: "TournamentChampion", record_id: late.id, action: "update").order(:id).last!
    assert_equal({ "linked_private" => true }, event.metadata_json)
    refute_includes event.api_json.to_json, "Synthetic Late MVP"
    refute_includes event.api_json.to_json, "Synthetic Late Note"
    refute_includes event.api_json.to_json, "Synthetic edit after bind"

    # Even if an undrained legacy importer inserts a bundled row after bind, v9 immediately fails closed.
    post_bind_id = db.select_value(<<~SQL)
      INSERT INTO tournament_champions (tournament_id, year, slug, champion_label, source, mvp_name, mvp_note, created_at, updated_at)
      VALUES (#{earliest.id}, 2024, '2024-gold', 'Class of 2021', 'Tournament archive',
        'Synthetic Rogue Legacy MVP', 'Synthetic Rogue Note', now(), now()) RETURNING id
    SQL
    rogue_event = AuditEvent.where(record_type: "TournamentChampion", record_id: post_bind_id, action: "create").last!
    assert_equal({ "linked_private" => true }, rogue_event.metadata_json)
    refute_includes rogue_event.api_json.to_json, "Synthetic Rogue Legacy MVP"
    refute_includes rogue_event.api_json.to_json, "Synthetic Rogue Note"
  end

  test "staff A to B reassignment supersedes A proof so system return to A audits privately when sibling in same year is bound" do
    staff = User.create!(email: "ab-return-staff@example.test", first_name: "Alex", last_name: "Staff", role: "admin")
    season_a = season("Synthetic 2024 A", year: 2024, start_date: Date.new(2024, 4, 1), end_date: Date.new(2024, 4, 5))
    season_b = season("Synthetic 2024 B", year: 2024, start_date: Date.new(2024, 6, 1), end_date: Date.new(2024, 6, 5))
    season_c = season("Synthetic 2024 C Bound", year: 2024, start_date: Date.new(2024, 8, 1), end_date: Date.new(2024, 8, 5))

    # Staff associates bundled champion with unbound tournament A, then moves it to unbound tournament B.
    champion = Audit::Context.with(actor: staff) do
      TournamentChampion.create!(
        tournament: season_a, year: 2024, slug: "2024-gold", source: "Tournament archive",
        champion_label: "Class of 2020", mvp_name: "Synthetic Return MVP", mvp_note: "Synthetic Return Note",
        notes: "Initial confirmed note"
      )
    end
    Audit::Context.with(actor: staff) { champion.update!(tournament: season_b) }
    refute champion.reload.tournament_inferred_from_year?
    refute Audit::ChampionProvenance.unconfirmed_bundled?(champion)

    # Bind sibling tournament C in the same archive year (succeeds because champion is confirmed on unbound B).
    HafapassTournamentBinding.create!(tournament: season_c, external_event_id: "synthetic-ab-sibling-2024")

    # Control: ordinary edit to the currently confirmed unbound association (B) stays unlinked and preserves metadata.
    Audit::Context.with(
      actor: staff, reason: "Confirmed B edit", request_id: "req-confirmed-b",
      http_method: "PATCH", route_path: "/api/v1/admin/tournaments/#{season_b.id}/champions/#{champion.id}",
      ip_address: "127.0.0.1"
    ) do
      champion.update!(notes: "Synthetic Confirmed B Note")
    end
    control_event = AuditEvent.where(record_type: "TournamentChampion", record_id: champion.id, action: "update").order(:id).last!
    assert_equal({}, control_event.metadata_json)
    assert_equal "Synthetic Confirmed B Note", control_event.after_json["notes"]
    assert_equal "Synthetic Return MVP", control_event.after_json["mvp_name"]
    assert_equal [ "admin", "Confirmed B edit", "req-confirmed-b", "PATCH", "127.0.0.1" ],
      [ control_event.actor_role, control_event.reason, control_event.request_id, control_event.http_method, control_event.ip_address ]

    # System reassignment moves the champion from B back to A without changing tournament_inferred_from_year.
    # Old A proof was superseded by A->B, and the current system write must be classified private BEFORE append.
    Audit::Context.with(
      actor: nil, actor_type: "system", reason: "Synthetic System Return Reason", request_id: "req-system-return",
      http_method: "POST", route_path: "/internal/system-return", ip_address: "127.0.0.1"
    ) do
      champion.update!(tournament: season_a)
    end
    refute champion.reload.tournament_inferred_from_year?
    assert_equal season_a.id, champion.tournament_id

    return_event = AuditEvent.where(record_type: "TournamentChampion", record_id: champion.id, action: "update").order(:id).last!
    assert_equal({ "linked_private" => true }, return_event.metadata_json)
    assert_equal [ "system", nil ], [ return_event.actor_type, return_event.actor_id ]
    allowed_keys = %w[highlight_video_id id recap_article_id tournament_id tournament_inferred_from_year year]
    assert_equal allowed_keys, return_event.before_json.keys.sort
    assert_equal allowed_keys, return_event.after_json.keys.sort
    assert_equal [ season_b.id, false ], return_event.before_json.values_at("tournament_id", "tournament_inferred_from_year")
    assert_equal [ season_a.id, false ], return_event.after_json.values_at("tournament_id", "tournament_inferred_from_year")
    %w[mvp_name mvp_note notes champion_label].each do |field|
      refute return_event.before_json.key?(field), "before_json leaked #{field}"
      refute return_event.after_json.key?(field), "after_json leaked #{field}"
    end
    %w[actor_name actor_email actor_role reason request_id http_method route_path ip_address].each do |field|
      assert_nil return_event.public_send(field), "Expected #{field} to be redacted on system return"
    end
    refute_includes return_event.api_json.to_json, "Synthetic Return MVP"
    refute_includes return_event.api_json.to_json, "Synthetic Return Note"
    refute_includes return_event.api_json.to_json, "Synthetic Confirmed B Note"
    refute_includes return_event.api_json.to_json, "Synthetic System Return Reason"

    assert Audit::ChampionProvenance.unconfirmed_bundled?(champion)
    assert_equal({ reconciled: 1 }, Audit::ChampionProvenance.reconcile!)
    assert champion.reload.tournament_inferred_from_year?
  end

  test "historical a55da11 and 41c645e bundled pairs fail closed while human-authored records with audit evidence stay confirmed" do
    db = ActiveRecord::Base.connection
    staff = User.create!(email: "historical-staff@example.test", first_name: "Sam", last_name: "Staff", role: "admin")

    # Verify the finite union covers all 50 current entries plus all 11 historical-only pairs from a55da11/41c645e.
    pair_count = Audit::ChampionProvenance::INFERRED_ARCHIVE_SLUGS.sum { |_source, slugs| slugs.uniq.size }
    assert_equal 61, pair_count

    current_pairs = JSON.parse(Rails.root.join("..", "data", "historical", "fd-alumni-champions.json").read).map do |entry|
      bracket = entry["bracket"].to_s.strip.downcase
      bracket_slug = bracket.present? && !%w[overall unknown].include?(bracket) ? bracket : nil
      slug = [ entry.fetch("year"), entry["editionLabel"].presence, bracket_slug ].compact.join("-").parameterize
      [ slug, entry["source"].to_s.strip ]
    end
    covered_pairs = Audit::ChampionProvenance::INFERRED_ARCHIVE_SLUGS.flat_map do |source, slugs|
      slugs.map { |slug| [ slug, source ] }
    end
    assert_empty(current_pairs - covered_pairs)

    # Synthetic historical-old-only fixtures from a55da11 and 41c645e (not present in 6611a44).
    historical_only_fixtures = [
      [ 2008, "2008", "FD alumni champions graphic" ],
      [ 2012, "2012", "FD alumni champions graphic" ],
      [ 2013, "2013", "FD alumni champions graphic" ],
      [ 2016, "2016", "FD alumni champions graphic" ],
      [ 2018, "2018", "FD alumni champions graphic / GSPN" ],
      [ 2019, "2019", "FD alumni champions graphic / GSPN" ],
      [ 2022, "2022", "GSPN / WhatsApp confirmation" ],
      [ 2023, "2023", "WhatsApp confirmation" ],
      [ 2024, "2024", "WhatsApp confirmation / GSPN" ],
      [ 2025, "2025", "GuamPDN / WhatsApp confirmation" ]
    ]

    historical_only_fixtures.each do |year, slug, source|
      earliest = season("Synthetic #{year} Earliest", year: year, start_date: Date.new(year, 4, 1), end_date: Date.new(year, 4, 5))
      bound = season("Synthetic #{year} Bound", year: year, start_date: Date.new(year, 7, 1), end_date: Date.new(year, 7, 5))
      row_id = db.select_value(<<~SQL)
        INSERT INTO tournament_champions (tournament_id, year, slug, champion_label, source, mvp_name, created_at, updated_at)
        VALUES (#{earliest.id}, #{year}, #{db.quote(slug)}, 'Class of 2017', #{db.quote(source)},
          'Synthetic Old Bundle MVP #{year}', now(), now()) RETURNING id
      SQL
      row = TournamentChampion.find(row_id)
      assert Audit::ChampionProvenance.unconfirmed_bundled?(row), "Expected #{slug} / #{source} to be unconfirmed"

      error = assert_raises(ActiveRecord::StatementInvalid) do
        db.transaction(requires_new: true) do
          HafapassTournamentBinding.create!(tournament: bound, external_event_id: "synthetic-old-bundle-#{year}")
        end
      end
      assert_includes error.message, "Unreconciled bundled archive champion for year #{year}"
    end

    # Also test the 41c645e-only 2024 source variant ("GSPN / WhatsApp confirmation" with slug "2024").
    season_2024_alt = Tournament.where(year: 2024).order(:id).first!
    TournamentChampion.find_by!(slug: "2024").destroy!
    v41_2024_id = db.select_value(<<~SQL)
      INSERT INTO tournament_champions (tournament_id, year, slug, champion_label, source, mvp_name, created_at, updated_at)
      VALUES (#{season_2024_alt.id}, 2024, '2024', 'Class of 2016/17', 'GSPN / WhatsApp confirmation',
        'Synthetic 41c645e MVP', now(), now()) RETURNING id
    SQL
    assert Audit::ChampionProvenance.unconfirmed_bundled?(TournamentChampion.find(v41_2024_id))

    # Human-authored custom record (non-bundled source) and user-created record with audit evidence
    # are NOT conflated with unconfirmed bundled records.
    season_2021 = season("Synthetic 2021 Custom", year: 2021, start_date: Date.new(2021, 4, 1), end_date: Date.new(2021, 4, 5))
    bound_2021 = season("Synthetic 2021 Bound", year: 2021, start_date: Date.new(2021, 7, 1), end_date: Date.new(2021, 7, 5))
    custom_admin = Audit::Context.with(actor: staff) do
      TournamentChampion.create!(
        tournament: season_2021, year: 2021, slug: "2021-#{season_2021.id}-overall",
        champion_label: "Class of 2006", source: "admin_confirmed", mvp_name: "Human Custom MVP"
      )
    end
    human_authored_matching_slug = Audit::Context.with(actor: staff) do
      TournamentChampion.create!(
        tournament: season_2021, year: 2021, slug: "2021",
        champion_label: "Class of 2006", source: "FD alumni champions graphic / GSPN", mvp_name: "Human Authored MVP"
      )
    end
    refute Audit::ChampionProvenance.unconfirmed_bundled?(custom_admin)
    refute Audit::ChampionProvenance.unconfirmed_bundled?(human_authored_matching_slug)

    # Binding another 2021 edition succeeds because both 2021 rows have human/custom provenance.
    db.transaction(requires_new: true) do
      HafapassTournamentBinding.create!(tournament: bound_2021, external_event_id: "synthetic-human-2021")
      raise ActiveRecord::Rollback
    end

    # Reconcile reconciles only the 10 unconfirmed historical bundled rows, leaving human-authored rows untouched.
    assert_equal({ reconciled: 10 }, Audit::ChampionProvenance.reconcile!)
    refute custom_admin.reload.tournament_inferred_from_year?
    refute human_authored_matching_slug.reload.tournament_inferred_from_year?
    assert TournamentChampion.find(v41_2024_id).tournament_inferred_from_year?
  end

  private

  def season(name, **attributes)
    Tournament.create!({
      name: name, year: 2027, start_date: Date.new(2027, 7, 1), end_date: Date.new(2027, 7, 15), status: "upcoming"
    }.merge(attributes))
  end

  def migrate(klass, direction)
    ActiveRecord::Migration.suppress_messages { klass.new.migrate(direction) }
  end
end

class P217MappingFloorRoundTripTest < ActionDispatch::IntegrationTest
  include P217MigrationSchema
  self.use_transactional_tests = false

  test "full pre-link reversal restores v8 and reapply preserves seeded legacy payloads and checkpoint" do
    with_migrated_schema(PRE_LINK_BASE) do |db, context|
      previous_key = ENV["AUDIT_CHECKPOINT_SIGNING_KEY"]
      tournament_id = db.select_value(<<~SQL)
        INSERT INTO tournaments (name, year, start_date, end_date, status, created_at, updated_at)
        VALUES ('Legacy finals', 2024, '2024-07-01', '2024-07-15', 'completed', now(), now()) RETURNING id
      SQL
      home, away = db.select_values(<<~SQL)
        INSERT INTO teams (tournament_id, display_name, class_year_label, created_at, updated_at)
        VALUES (#{tournament_id}, 'Legacy Home', '2020', now(), now()),
               (#{tournament_id}, 'Legacy Away', '2021', now(), now()) RETURNING id
      SQL
      performers = [ { "playerName" => "Legacy scorer", "statLine" => "23 pts" } ]
      game_id = db.select_value(<<~SQL)
        INSERT INTO games (tournament_id, home_team_id, away_team_id, start_time, venue, status,
          home_score, away_score, top_performers_json, created_at, updated_at)
        VALUES (#{tournament_id}, #{home}, #{away}, now(), 'Old Gym', 'final', 72, 61,
          #{db.quote(performers.to_json)}, now(), now()) RETURNING id
      SQL
      champion_id = db.select_value(<<~SQL)
        INSERT INTO tournament_champions (tournament_id, year, slug, champion_label, source, mvp_name, mvp_note, created_at, updated_at)
        VALUES (#{tournament_id}, 2024, '2024-gold', 'Class of 2020', 'Tournament archive',
          'Legacy MVP', 'Legacy MVP note', now(), now()) RETURNING id
      SQL
      ENV["AUDIT_CHECKPOINT_SIGNING_KEY"] = "p217-checkpoint-test-key"
      checkpoint = Audit::CheckpointService.create!
      assert checkpoint.hmac_signature.present?

      ActiveRecord::Migration.suppress_messages { context.migrate(EXPANDED) }
      assert_equal "FD audit capture v9", capture_version(db)
      assert_equal checkpoint.id, Audit::CheckpointService.verify![:latest_checkpoint_id]
      assert Audit::CheckpointService.verify![:valid]
      assert TournamentChampion.find(champion_id).tournament_inferred_from_year?

      ActiveRecord::Migration.suppress_messages { context.migrate(PRE_LINK_BASE) }
      assert_equal PRE_LINK_BASE, context.current_version
      assert_equal "FD audit capture v8", capture_version(db)
      assert_equal Audit::DatabaseTriggers::CAPTURE_SQL_V8.split("AS $$\n", 2).last.split("$$;", 2).first,
        db.select_value("SELECT prosrc FROM pg_proc WHERE oid = 'fd_audit_capture()'::regprocedure").delete_prefix("\n")
      refute db.table_exists?(:hafapass_tournament_bindings)
      refute db.table_exists?(:audit_capture_v9_floor)
      refute db.table_exists?(:audit_privacy_scopes)
      refute db.column_exists?(:games, :top_performer_entries_json)
      refute db.column_exists?(:tournament_champions, :mvp_entries_json)
      refute db.column_exists?(:teams, :hafapass_team_id)
      refute db.column_exists?(:roster_entries, :expected_hafapass_player_id)
      assert db.index_exists?(:teams, name: "index_teams_on_tournament_and_display_name")
      assert db.index_exists?(:roster_entries, name: "index_roster_entries_on_team_and_lower_name")

      db.execute("UPDATE games SET venue = 'Rollback Gym V8' WHERE id = #{game_id}")
      event = AuditEvent.where(record_type: "Game", record_id: game_id).order(:id).last!
      assert_operator event.id, :>, checkpoint.last_audit_event_id
      assert_equal "Rollback Gym V8", event.after_json.fetch("venue")

      ActiveRecord::Migration.suppress_messages { context.migrate(EXPANDED) }
      assert_equal "FD audit capture v9", capture_version(db)
      assert Audit::CheckpointService.verify![:valid]
      assert_equal checkpoint.id, Audit::CheckpointService.verify![:latest_checkpoint_id]
      assert_equal [], Game.find(game_id).top_performer_entries_json
      assert_equal [], TournamentChampion.find(champion_id).mvp_entries_json

      get "/api/v1/public/schedule", params: { tournamentId: tournament_id }
      assert_response :ok
      assert_equal performers, response.parsed_body.fetch("games").find { |game| game["id"] == game_id.to_s }.fetch("topPerformers")
      get "/api/v1/public/champions"
      assert_response :ok
      champion = response.parsed_body.fetch("championRecords").find { |entry| entry["id"] == champion_id.to_s }
      assert_equal [ "Legacy MVP", "Legacy MVP note" ], champion.values_at("mvpName", "mvpNote")
    ensure
      ENV["AUDIT_CHECKPOINT_SIGNING_KEY"] = previous_key
    end
  end

  test "bundled archive champion whose inferred tournament had its year corrected defaults to conservative year-wide privacy" do
    with_migrated_schema(PRE_LINK_BASE) do |db, context|
      tournament_id = db.select_value(<<~SQL)
        INSERT INTO tournaments (name, year, start_date, end_date, status, created_at, updated_at)
        VALUES ('Synthetic 2024 Corrected', 2024, '2024-07-01', '2024-07-15', 'completed', now(), now()) RETURNING id
      SQL
      champion_id = db.select_value(<<~SQL)
        INSERT INTO tournament_champions (tournament_id, year, slug, champion_label, source, mvp_name, mvp_note, created_at, updated_at)
        VALUES (#{tournament_id}, 2024, '2024-gold', 'Class of 2020', 'Tournament archive',
          'Synthetic Year Correction MVP', 'Synthetic Year Correction Note', now(), now()) RETURNING id
      SQL

      # Staff corrects the tournament's year before p2.17 rolls out; the bundled champion still references that tournament.
      db.execute("UPDATE tournaments SET year = 2025 WHERE id = #{tournament_id}")

      ActiveRecord::Migration.suppress_messages { context.migrate(EXPANDED) }
      champion = TournamentChampion.find(champion_id)
      assert champion.tournament_inferred_from_year?

      # Later, a different 2024 edition is bound. The year-corrected bundled champion fails closed to year-wide privacy.
      bound_2024 = Tournament.create!(
        name: "Synthetic Bound 2024", year: 2024,
        start_date: Date.new(2024, 8, 1), end_date: Date.new(2024, 8, 15), status: "upcoming"
      )
      HafapassTournamentBinding.create!(tournament: bound_2024, external_event_id: "synthetic-year-correction-2024")

      champion.update!(notes: "Synthetic edit on year-corrected champion")
      event = AuditEvent.where(record_type: "TournamentChampion", record_id: champion.id, action: "update").order(:id).last!
      assert_equal({ "linked_private" => true }, event.metadata_json)
      refute_includes event.api_json.to_json, "Synthetic Year Correction MVP"
      refute_includes event.api_json.to_json, "Synthetic Year Correction Note"
      refute_includes event.api_json.to_json, "Synthetic edit on year-corrected champion"
    end
  end

  test "a failed concurrent index build is repaired and an invalid legacy index blocks reversal" do
    with_migrated_schema(20261206002100) do |db, context|
      migration = 20261206002110
      scoped = "index_teams_on_hafapass_team_id"
      legacy = "index_teams_on_tournament_and_display_name"
      interrupt_index_build(db, scoped, "(hafapass_team_id) WHERE hafapass_team_id IS NOT NULL")
      assert_equal({ "indisvalid" => false, "indisready" => false }, index_state(db, scoped))

      ActiveRecord::Migration.suppress_messages { context.run(:up, migration) }
      assert_equal({ "indisvalid" => true, "indisready" => true }, index_state(db, scoped))
      db.remove_index(:teams, name: legacy)
      interrupt_index_build(db, legacy, "(tournament_id, display_name)")
      assert_equal({ "indisvalid" => false, "indisready" => false }, index_state(db, legacy))

      error = assert_raises(StandardError) do
        ActiveRecord::Migration.suppress_messages { context.run(:down, migration) }
      end
      assert_includes error.message, "Wrong definition or validity for index #{legacy}"
      assert index_state(db, scoped).fetch("indisvalid")

      db.remove_index(:teams, name: legacy)
      db.add_index(:teams, %i[tournament_id display_name], name: legacy, unique: true)
      ActiveRecord::Migration.suppress_messages { context.run(:down, migration) }
      assert_nil index_state(db, scoped)
      assert index_state(db, legacy).fetch("indisvalid")
    end
  end

  test "partial concurrent team index build supports forward recovery and guarded pre-link abort" do
    first = "index_teams_on_hafapass_team_id"
    second = "index_teams_on_tournament_and_display_name_unlinked"
    legacy = "index_teams_on_tournament_and_display_name"

    # Forward recovery after first index commits and second build fails (migration unrecorded).
    with_migrated_schema(20261206002100) do |db, context|
      db.add_index(:teams, :hafapass_team_id, name: first, unique: true, where: "hafapass_team_id IS NOT NULL")
      interrupt_index_build(db, second, "(tournament_id, display_name) WHERE hafapass_team_id IS NULL", table: :teams)
      refute_includes db.select_values("SELECT version FROM schema_migrations"), "20261206002110"
      assert_equal({ "indisvalid" => false, "indisready" => false }, index_state(db, second))

      ActiveRecord::Migration.suppress_messages { context.migrate(EXPANDED) }
      assert_includes db.select_values("SELECT version FROM schema_migrations"), "20261206002110"
      assert_equal({ "indisvalid" => true, "indisready" => true }, index_state(db, first))
      assert_equal({ "indisvalid" => true, "indisready" => true }, index_state(db, second))
    end

    # Pre-link abort after partial build verifies guards and cleans valid + invalid matching staged indexes.
    with_migrated_schema(20261206002100) do |db, context|
      db.add_index(:teams, :hafapass_team_id, name: first, unique: true, where: "hafapass_team_id IS NOT NULL")
      interrupt_index_build(db, second, "(tournament_id, display_name) WHERE hafapass_team_id IS NULL", table: :teams)

      # Guard 1: Mismatched staged index definition is refused and never dropped.
      db.remove_index(:teams, name: second)
      db.add_index(:teams, :display_name, name: second)
      error = assert_raises(StandardError) { ActiveRecord::Migration.suppress_messages { context.run(:down, 20261206002010) } }
      assert_includes error.message, "Wrong definition or validity for index #{second}"
      assert index_state(db, second).present?
      db.remove_index(:teams, name: second)
      interrupt_index_build(db, second, "(tournament_id, display_name) WHERE hafapass_team_id IS NULL", table: :teams)

      # Guard 2: Unhealthy legacy unique index blocks abort cleanup.
      db.remove_index(:teams, name: legacy)
      error = assert_raises(StandardError) { ActiveRecord::Migration.suppress_messages { context.run(:down, 20261206002010) } }
      assert_includes error.message, "Wrong definition or validity for index #{legacy}"
      assert index_state(db, first).fetch("indisvalid")
      db.add_index(:teams, %i[tournament_id display_name], name: legacy, unique: true)

      # Guard 3: Activation blocks abort cleanup before removing staged indexes or columns.
      tournament = Tournament.create!(name: "Synthetic Guard", year: 2027,
        start_date: Date.new(2027, 7, 1), end_date: Date.new(2027, 7, 15))
      db.transaction(requires_new: true) do
        HafapassTournamentBinding.create!(tournament: tournament, external_event_id: "synthetic-team-abort-guard")
        error = assert_raises(StandardError) { ActiveRecord::Migration.suppress_messages { context.run(:down, 20261206002010) } }
        assert_instance_of ActiveRecord::IrreversibleMigration, error.cause
        assert_includes error.message, "Linked privacy data or explicit publication settings require the expanded schema"
        assert_equal({ "indisvalid" => true, "indisready" => true }, index_state(db, first))
        assert_equal({ "indisvalid" => false, "indisready" => false }, index_state(db, second))
        assert db.column_exists?(:teams, :hafapass_team_id)
        raise ActiveRecord::Rollback
      end
      tournament.destroy!

      # Clean pre-link abort removes both valid and invalid matching staged indexes and restores PRE_LINK_BASE.
      ActiveRecord::Migration.suppress_messages { context.migrate(PRE_LINK_BASE) }
      assert_equal PRE_LINK_BASE, context.current_version
      assert_nil index_state(db, first)
      assert_nil index_state(db, second)
      assert index_state(db, legacy).fetch("indisvalid")
      refute db.column_exists?(:teams, :hafapass_team_id)
      assert_equal "FD audit capture v8", capture_version(db)
    end
  end

  test "stage down checks recorded index migration ledger before empty-catalog early return" do
    team_first = "index_teams_on_hafapass_team_id"
    team_second = "index_teams_on_tournament_and_display_name_unlinked"
    roster_first = "index_roster_entries_on_expected_hafapass_player_id"
    roster_second = "index_roster_entries_on_team_and_lower_name_unlinked"
    roster_third = "index_roster_entries_on_published_by_id"

    # Case 1: Recorded index migration with scoped indexes already missing from catalog MUST block stage down.
    with_migrated_schema(EXPANDED) do |db, context|
      [ team_first, team_second ].each { |name| db.remove_index(:teams, name: name) }
      [ roster_first, roster_second, roster_third ].each { |name| db.remove_index(:roster_entries, name: name) }
      assert_includes db.select_values("SELECT version FROM schema_migrations"), "20261206002110"
      assert_includes db.select_values("SELECT version FROM schema_migrations"), "20261206002120"
      assert_nil index_state(db, team_first)
      assert_nil index_state(db, team_second)
      assert_nil index_state(db, roster_first)

      team_error = assert_raises(StandardError) { ActiveRecord::Migration.suppress_messages { context.run(:down, 20261206002010) } }
      assert_instance_of ActiveRecord::MigrationError, team_error.cause
      assert_includes team_error.message, "Roll back the HafaPass mapping indexes before removing their columns"
      assert db.column_exists?(:teams, :hafapass_team_id)

      roster_error = assert_raises(StandardError) { ActiveRecord::Migration.suppress_messages { context.run(:down, 20261206002020) } }
      assert_instance_of ActiveRecord::MigrationError, roster_error.cause
      assert_includes roster_error.message, "Roll back the HafaPass mapping indexes before removing their columns"
      assert db.column_exists?(:roster_entries, :expected_hafapass_player_id)
    end

    # Case 2: Unrecorded index migration with no scoped indexes in catalog is a clean no-op and allows stage down.
    with_migrated_schema(20261206002100) do |db, context|
      refute_includes db.select_values("SELECT version FROM schema_migrations"), "20261206002110"
      assert_nil index_state(db, team_first)
      assert_nil index_state(db, team_second)

      ActiveRecord::Migration.suppress_messages { context.run(:down, 20261206002010) }
      refute db.column_exists?(:teams, :hafapass_team_id)
    end

    # Case 3: Unrecorded index migration with only an invalid matching partial index remains abortable pre-link.
    with_migrated_schema(20261206002100) do |db, context|
      interrupt_index_build(db, team_first, "(hafapass_team_id) WHERE hafapass_team_id IS NOT NULL", table: :teams)
      refute_includes db.select_values("SELECT version FROM schema_migrations"), "20261206002110"
      assert_equal({ "indisvalid" => false, "indisready" => false }, index_state(db, team_first))

      ActiveRecord::Migration.suppress_messages { context.run(:down, 20261206002010) }
      assert_nil index_state(db, team_first)
      refute db.column_exists?(:teams, :hafapass_team_id)
    end
  end

  test "db:schema:load guard checks companion test DB in development before any schema writes without creating databases" do
    require "rake"
    Rails.application.load_tasks unless Rake::Task.task_defined?("audit:require_unexpanded_schema_load")

    base_config = ActiveRecord::Base.connection.raw_connection.conninfo_hash.slice(:host, :port, :user, :password)
    pg_admin_config = base_config.merge(dbname: "postgres")
    suffix = SecureRandom.hex(6)
    dev_db_name = "fd_alumni_p217_guard_dev_#{suffix}"
    test_db_name = "fd_alumni_p217_guard_test_#{suffix}"

    original_configs = ActiveRecord::Base.configurations
    original_task_env = ActiveRecord::Tasks::DatabaseTasks.env
    original_db_config = ActiveRecord::Base.connection_db_config
    original_database_url = ENV["DATABASE_URL"]
    original_skip_test = ENV["SKIP_TEST_DATABASE"]

    admin = PG.connect(pg_admin_config)
    admin.exec("CREATE DATABASE #{PG::Connection.quote_ident(test_db_name)}")
    expanded_test = PG.connect(base_config.merge(dbname: test_db_name))
    expanded_test.exec("CREATE TABLE audit_capture_v9_floor (version integer PRIMARY KEY)")
    expanded_test.exec("INSERT INTO audit_capture_v9_floor (version) VALUES (9)")
    expanded_test.exec("CREATE TABLE p217_guard_sentinel (label text NOT NULL)")
    expanded_test.exec("INSERT INTO p217_guard_sentinel (label) VALUES ('must-survive')")
    expanded_test.close

    db_base_hash = {
      "adapter" => "postgresql",
      "encoding" => "unicode",
      "host" => base_config[:host],
      "port" => base_config[:port]&.to_i,
      "username" => base_config[:user],
      "password" => base_config[:password]
    }.compact

    ActiveRecord::Base.configurations = ActiveRecord::DatabaseConfigurations.new(
      "development" => db_base_hash.merge("database" => dev_db_name),
      "test" => db_base_hash.merge("database" => test_db_name)
    )
    ActiveRecord::Tasks::DatabaseTasks.env = "development"
    ENV.delete("DATABASE_URL")
    ENV.delete("SKIP_TEST_DATABASE")

    # 1. Missing development DB + expanded test DB: guard refuses on test DB and NEVER creates development DB.
    Rake::Task["audit:require_unexpanded_schema_load"].reenable
    _stdout, stderr = capture_io do
      assert_raises(SystemExit) { Rake::Task["audit:require_unexpanded_schema_load"].execute }
    end
    assert_includes stderr, "Refusing db:schema:load into an expanded database (test:primary)"
    assert_nil admin.exec_params("SELECT 1 FROM pg_database WHERE datname = $1", [ dev_db_name ]).first

    # 2. Fresh empty development DB + expanded test DB: invoking db:schema:load aborts BEFORE any schema writes to either DB.
    admin.exec("CREATE DATABASE #{PG::Connection.quote_ident(dev_db_name)}")
    %w[db:load_config db:check_protected_environments audit:require_unexpanded_schema_load db:schema:load].each do |name|
      Rake::Task[name].reenable
    end
    _stdout, stderr = capture_io do
      assert_raises(SystemExit) { Rake::Task["db:schema:load"].invoke }
    end
    assert_includes stderr, "Refusing db:schema:load into an expanded database (test:primary)"

    dev_check = PG.connect(base_config.merge(dbname: dev_db_name))
    dev_tables = dev_check.exec("SELECT tablename FROM pg_tables WHERE schemaname = 'public'").column_values(0)
    dev_check.close
    assert_empty dev_tables, "Expected fresh development DB to receive zero schema writes when test DB is expanded"

    test_check = PG.connect(base_config.merge(dbname: test_db_name))
    assert_equal [ "must-survive" ], test_check.exec("SELECT label FROM p217_guard_sentinel").column_values(0)
    assert_equal [ "9" ], test_check.exec("SELECT version FROM audit_capture_v9_floor").column_values(0)
    test_check.close

    # 3. SKIP_TEST_DATABASE=1 scopes db:schema:load to development only, so guard passes on fresh dev DB.
    ENV["SKIP_TEST_DATABASE"] = "1"
    Rake::Task["audit:require_unexpanded_schema_load"].reenable
    assert_nothing_raised { Rake::Task["audit:require_unexpanded_schema_load"].execute }
    ENV.delete("SKIP_TEST_DATABASE")

    # 4. DATABASE_URL set scopes db:schema:load to development only, so guard passes on fresh dev DB.
    ENV["DATABASE_URL"] = "postgresql://#{base_config[:user]}@#{base_config[:host]}:#{base_config[:port]}/#{dev_db_name}"
    Rake::Task["audit:require_unexpanded_schema_load"].reenable
    assert_nothing_raised { Rake::Task["audit:require_unexpanded_schema_load"].execute }
  ensure
    ENV["DATABASE_URL"] = original_database_url
    ENV["SKIP_TEST_DATABASE"] = original_skip_test
    ActiveRecord::Tasks::DatabaseTasks.env = original_task_env
    ActiveRecord::Base.configurations = original_configs
    ActiveRecord::Base.establish_connection(original_db_config) if original_db_config
    if admin
      [ dev_db_name, test_db_name ].each do |db_name|
        next unless db_name
        admin.exec_params("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()", [ db_name ])
        admin.exec("DROP DATABASE IF EXISTS #{PG::Connection.quote_ident(db_name)}")
      end
      admin.close
    end
  end

  test "partial concurrent roster index build supports forward recovery and guarded pre-link abort" do
    first = "index_roster_entries_on_expected_hafapass_player_id"
    second = "index_roster_entries_on_team_and_lower_name_unlinked"
    third = "index_roster_entries_on_published_by_id"
    legacy = "index_roster_entries_on_team_and_lower_name"

    # Forward recovery after first index commits, second build fails invalid, third unbuilt (migration unrecorded).
    with_migrated_schema(20261206002110) do |db, context|
      db.add_index(:roster_entries, :expected_hafapass_player_id, name: first, unique: true, where: "expected_hafapass_player_id IS NOT NULL")
      interrupt_index_build(db, second, "(team_id, lower(btrim((name)::text))) WHERE expected_hafapass_player_id IS NULL", table: :roster_entries)
      refute_includes db.select_values("SELECT version FROM schema_migrations"), "20261206002120"
      assert_equal({ "indisvalid" => false, "indisready" => false }, index_state(db, second))
      assert_nil index_state(db, third)

      ActiveRecord::Migration.suppress_messages { context.migrate(EXPANDED) }
      assert_includes db.select_values("SELECT version FROM schema_migrations"), "20261206002120"
      [ first, second, third ].each do |name|
        assert_equal({ "indisvalid" => true, "indisready" => true }, index_state(db, name))
      end
    end

    # Pre-link abort after partial build verifies guards and cleans valid + invalid matching staged indexes.
    with_migrated_schema(20261206002110) do |db, context|
      db.add_index(:roster_entries, :expected_hafapass_player_id, name: first, unique: true, where: "expected_hafapass_player_id IS NOT NULL")
      interrupt_index_build(db, second, "(team_id, lower(btrim((name)::text))) WHERE expected_hafapass_player_id IS NULL", table: :roster_entries)

      # Guard 1: Mismatched staged index definition is refused and preserved.
      db.remove_index(:roster_entries, name: second)
      db.add_index(:roster_entries, :name, name: second)
      error = assert_raises(StandardError) { ActiveRecord::Migration.suppress_messages { context.run(:down, 20261206002020) } }
      assert_includes error.message, "Wrong definition or validity for index #{second}"
      assert index_state(db, second).present?
      db.remove_index(:roster_entries, name: second)
      interrupt_index_build(db, second, "(team_id, lower(btrim((name)::text))) WHERE expected_hafapass_player_id IS NULL", table: :roster_entries)

      # Guard 2: Missing/wrong legacy unique index blocks abort cleanup.
      db.remove_index(:roster_entries, name: legacy)
      db.add_index(:roster_entries, %i[team_id name], unique: true, name: legacy)
      error = assert_raises(StandardError) { ActiveRecord::Migration.suppress_messages { context.run(:down, 20261206002020) } }
      assert_includes error.message, "Wrong definition or validity for index #{legacy}"
      assert index_state(db, first).fetch("indisvalid")
      db.remove_index(:roster_entries, name: legacy)
      db.add_index(:roster_entries, "team_id, lower(btrim((name)::text))", unique: true, name: legacy)

      # Guard 3: Activation blocks roster abort cleanup before removing staged indexes or columns.
      tournament = Tournament.create!(name: "Synthetic Roster Guard", year: 2027,
        start_date: Date.new(2027, 7, 1), end_date: Date.new(2027, 7, 15))
      db.transaction(requires_new: true) do
        HafapassTournamentBinding.create!(tournament: tournament, external_event_id: "synthetic-roster-abort-guard")
        error = assert_raises(StandardError) { ActiveRecord::Migration.suppress_messages { context.run(:down, 20261206002020) } }
        assert_instance_of ActiveRecord::IrreversibleMigration, error.cause
        assert_includes error.message, "Linked privacy data or explicit publication settings require the expanded schema"
        assert_equal({ "indisvalid" => true, "indisready" => true }, index_state(db, first))
        assert_equal({ "indisvalid" => false, "indisready" => false }, index_state(db, second))
        assert db.column_exists?(:roster_entries, :expected_hafapass_player_id)
        raise ActiveRecord::Rollback
      end
      tournament.destroy!

      # Clean pre-link abort removes valid + invalid matching staged roster indexes and restores PRE_LINK_BASE.
      ActiveRecord::Migration.suppress_messages { context.migrate(PRE_LINK_BASE) }
      assert_equal PRE_LINK_BASE, context.current_version
      [ first, second, third ].each { |name| assert_nil index_state(db, name) }
      assert index_state(db, legacy).fetch("indisvalid")
      refute db.column_exists?(:roster_entries, :expected_hafapass_player_id)
      assert_equal "FD audit capture v8", capture_version(db)
    end
  end

  private

  def capture_version(db)
    db.select_value("SELECT obj_description('fd_audit_capture()'::regprocedure, 'pg_proc')")
  end

  def interrupt_index_build(db, name, keys, table: :teams)
    with_pg_session(db) do |writer|
      writer.exec("BEGIN")
      writer.exec("LOCK TABLE #{table} IN ROW EXCLUSIVE MODE")
      assert_raises(ActiveRecord::QueryCanceled) do
        db.execute("SET statement_timeout = '500ms'")
        db.execute("CREATE UNIQUE INDEX CONCURRENTLY #{name} ON #{table} #{keys}")
      ensure
        db.execute("RESET statement_timeout")
      end
    end
  end

  def index_state(db, name)
    db.select_one("SELECT indisvalid, indisready FROM pg_index WHERE indexrelid = to_regclass(#{db.quote(name)})")
  end
end
