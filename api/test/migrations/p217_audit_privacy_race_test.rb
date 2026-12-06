require "test_helper"
require_relative "../support/p217_migration_schema"

class P217AuditPrivacyRaceTest < ActiveSupport::TestCase
  include P217MigrationSchema
  self.use_transactional_tests = false

  test "binding and capture fail closed on the affected season and archive year only" do
    with_migrated_schema do |db|
      affected = season("Affected", 2027)
      unrelated = season("Unrelated", 2027)
      with_pg_session(db) do |other|
        other.exec("BEGIN")
        insert_team(other, affected.id)
        error = assert_raises(ActiveRecord::LockWaitTimeout) { bind(affected) }
        assert_includes error.message, "Concurrent audit privacy topology change"
        other.exec("ROLLBACK")

        other.exec("BEGIN")
        other.exec_params(<<~SQL, [ affected.id ])
          INSERT INTO hafapass_tournament_bindings (tournament_id, external_event_id, created_at, updated_at)
          VALUES ($1, 'synthetic-binding', now(), now())
        SQL
        assert_raises(ActiveRecord::LockWaitTimeout) { team(affected, "Competing team") }
        assert_raises(ActiveRecord::LockWaitTimeout) do
          TournamentChampion.create!(year: 2027, champion_label: "Year-only archive", mvp_name: "Private name")
        end
        ordinary = team(unrelated, "Ordinary team")
        assert_equal "Ordinary team", audit_for("Team", ordinary.id).after_json["display_name"]
        other.exec("COMMIT")

        linked = team(affected, "Private team")
        assert_equal({ "id" => linked.id, "tournament_id" => affected.id }, audit_for("Team", linked.id).after_json)
      end
    end
  end

  test "scores and playoff advancement coexist with unrelated writes in the same season" do
    with_migrated_schema do |db|
      tournament = season("Playoffs", 2027)
      home = team(tournament, "Home")
      away = team(tournament, "Away")
      placeholder = team(tournament, "Winner MP1", "WMP1")
      target = tournament.games.create!(home_team: placeholder, away_team: away, start_time: 2.days.from_now,
        phase: "playoff", bracket_round: "semifinal", bracket_slot: 1, placeholder: true)
      feeder = tournament.games.create!(home_team: home, away_team: away, start_time: 1.day.from_now,
        phase: "playoff", bracket_round: "quarterfinal", bracket_slot: 1, next_game: target, next_game_slot: "home")
      ordinary = tournament.games.create!(home_team: home, away_team: away, start_time: Time.current)
      unrelated = season("Other season", 2028)

      with_pg_session(db) do |other|
        other.exec("BEGIN")
        other.exec_params("UPDATE games SET venue = 'Concurrent edit' WHERE id = $1", [ ordinary.id ])
        result = Games::RecordResult.call(feeder, { status: "final", home_score: 72, away_score: 60 }, interactive: false)
        assert result.ok?
        assert_equal true, result.body.dig(:bracketAdvancement, :advanced)
        assert_equal home.id, target.reload.home_team_id
        assert_equal 72, audit_for("Game", feeder.id).after_json["home_score"]
        other.exec("COMMIT")
        assert_equal "Concurrent edit", ordinary.reload.venue

        other.exec("BEGIN")
        other.exec_params(<<~SQL, [ unrelated.id ])
          INSERT INTO hafapass_tournament_bindings (tournament_id, external_event_id, created_at, updated_at)
          VALUES ($1, 'other-season-binding', now(), now())
        SQL
        result = Games::RecordResult.call(ordinary, { home_score: 31, away_score: 27, status: "live" }, interactive: false)
        assert result.ok?
        assert_equal 31, ordinary.reload.home_score
        other.exec("ROLLBACK")
      end
    end
  end

  test "a roster writer cannot read a team through a concurrent reparent" do
    with_migrated_schema do |db|
      legacy = season("Legacy season", 2027)
      bound = season("Bound season", 2028)
      bind(bound)
      moving_team = team(legacy, "Moving team")
      roster = moving_team.roster_entries.create!(name: "Previously visible")
      with_pg_session(db) do |other|
        other.exec("BEGIN")
        other.exec_params("UPDATE teams SET tournament_id = $1 WHERE id = $2", [ bound.id, moving_team.id ])
        assert_raises(ActiveRecord::LockWaitTimeout) { roster.update!(name: "Racing edit") }
        other.exec("COMMIT")

        roster.reload.update!(name: "Private edit")
        event = audit_for("RosterEntry", roster.id)
        expected = { "id" => roster.id, "team_id" => moving_team.id }
        assert_equal [ expected, expected ], [ event.before_json, event.after_json ]
        assert_equal bound.id, event.tournament_id
      end
    end
  end

  test "a repeatable-read capture rejects a binding committed after its snapshot" do
    with_migrated_schema do |db|
      tournament = season("Stale snapshot", 2027)
      with_pg_session(db) do |other|
        other.exec("BEGIN ISOLATION LEVEL REPEATABLE READ")
        other.exec("SELECT count(*) FROM hafapass_tournament_bindings")
        bind(tournament)
        assert_raises(PG::TRSerializationFailure) { insert_team(other, tournament.id) }
        other.exec("ROLLBACK")

        id = insert_team(other, tournament.id)
        assert_equal({ "id" => id, "tournament_id" => tournament.id }, audit_for("Team", id).after_json)
      end
    end
  end

  test "a concurrent old writer bounds the first install and can keep writing during backfill and reinstall" do
    with_migrated_schema(PRE_LINK_BASE) do |db, context|
      # The old writer uses only columns it knew before the expand.
      unrelated, eligible = db.select_values(<<~SQL)
        INSERT INTO tournaments (name, year, start_date, end_date, status, created_at, updated_at)
        VALUES ('Unrelated', 2027, '2027-07-01', '2027-07-15', 'upcoming', now(), now()),
               ('Completed', 2028, '2028-07-01', '2028-07-15', 'completed', now(), now()) RETURNING id
      SQL
      with_pg_session(db) do |other|
        legacy_team = insert_team(other, unrelated)
        other.exec("BEGIN")
        other.exec_params("UPDATE teams SET display_name = 'Old writer' WHERE id = $1", [ legacy_team ])
        started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
        error = assert_raises(StandardError) do
          ActiveRecord::Migration.suppress_messages { context.run(:up, 20261206002000) }
        end
        assert_includes error.message, "could not obtain lock on relation \"audit_events\""
        assert_operator Process.clock_gettime(Process::CLOCK_MONOTONIC) - started, :<, 4
        refute db.table_exists?(:audit_capture_v9_floor)
        other.exec("COMMIT")
        assert_equal "Old writer", audit_for("Team", legacy_team).after_json["display_name"]

        ActiveRecord::Migration.suppress_messages { context.migrate(20261206002040) }
        other.exec("BEGIN")
        other.exec_params("UPDATE teams SET display_name = 'Still writing' WHERE id = $1", [ legacy_team ])
        ActiveRecord::Migration.suppress_messages { context.run(:up, 20261206002100) }
        Audit::DatabaseTriggers.install!(db)
        assert_equal "legacy_public", db.select_value("SELECT roster_publication_policy FROM tournaments WHERE id = #{eligible}")
        other.exec("COMMIT")
        assert_equal "Still writing", audit_for("Team", legacy_team).after_json["display_name"]
      end
    end
  end

  private

  def season(name, year, status: "upcoming")
    Tournament.create!(name: name, year: year, start_date: Date.new(year, 7, 1), end_date: Date.new(year, 7, 15), status: status)
  end

  def team(tournament, name, class_year_label = "2020")
    tournament.teams.create!(class_year_label: class_year_label, display_name: name)
  end

  def insert_team(session, tournament_id)
    session.exec_params(<<~SQL, [ tournament_id ]).getvalue(0, 0).to_i
      INSERT INTO teams (tournament_id, display_name, class_year_label, created_at, updated_at)
      VALUES ($1, 'Concurrent legacy team', '2020', now(), now()) RETURNING id
    SQL
  end

  def bind(tournament)
    HafapassTournamentBinding.create!(tournament: tournament, external_event_id: "binding-#{tournament.id}")
  end

  def audit_for(type, id)
    AuditEvent.where(record_type: type, record_id: id).order(:id).last!
  end
end
