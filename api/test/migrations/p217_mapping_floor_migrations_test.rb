require "test_helper"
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
