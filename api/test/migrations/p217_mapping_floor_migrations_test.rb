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

  private

  def capture_version(db)
    db.select_value("SELECT obj_description('fd_audit_capture()'::regprocedure, 'pg_proc')")
  end

  def interrupt_index_build(db, name, keys)
    with_pg_session(db) do |writer|
      writer.exec("BEGIN")
      writer.exec("LOCK TABLE teams IN ROW EXCLUSIVE MODE")
      assert_raises(ActiveRecord::QueryCanceled) do
        db.execute("SET statement_timeout = '500ms'")
        db.execute("CREATE UNIQUE INDEX CONCURRENTLY #{name} ON teams #{keys}")
      ensure
        db.execute("RESET statement_timeout")
      end
    end
  end

  def index_state(db, name)
    db.select_one("SELECT indisvalid, indisready FROM pg_index WHERE indexrelid = to_regclass(#{db.quote(name)})")
  end
end
