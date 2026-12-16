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

  test "initial binding fails closed on repeatable read and serializable isolation including same-window late bundled writes" do
    with_migrated_schema do |db|
      earliest_2025 = season("Synthetic 2025 Earliest", 2025)
      bound_2025 = season("Synthetic 2025 Bound", 2025)

      # Both REPEATABLE READ and SERIALIZABLE fail closed before a late bundled row is even inserted,
      # and cannot bypass a same-window late legacy 2025-maroon write committed after snapshot establishment.
      [ "REPEATABLE READ", "SERIALIZABLE" ].each_with_index do |isolation, idx|
        with_pg_session(db) do |binder|
          with_pg_session(db) do |legacy_writer|
            binder.exec("BEGIN ISOLATION LEVEL #{isolation}")
            # Establish the transaction snapshot before the concurrent bundled archive write commits.
            binder.exec("SELECT count(*) FROM tournament_champions")

            if idx == 0
              legacy_writer.exec_params(<<~SQL, [ earliest_2025.id ])
                INSERT INTO tournament_champions (tournament_id, year, slug, champion_label, source, mvp_name, created_at, updated_at)
                VALUES ($1, 2025, '2025-maroon', 'Class of 2002/04', 'GuamPDN / WhatsApp confirmation',
                  'Synthetic Late 2025 MVP', now(), now())
              SQL
            end

            error = assert_raises(PG::InvalidTransactionState) do
              binder.exec_params(<<~SQL, [ bound_2025.id, "stale-#{idx}" ])
                INSERT INTO hafapass_tournament_bindings (tournament_id, external_event_id, created_at, updated_at)
                VALUES ($1, $2, now(), now())
              SQL
            end
            assert_includes error.message, "Initial HafaPass binding requires read committed transaction isolation"
            assert_includes error.message, isolation.downcase
            binder.exec("ROLLBACK")
          end
        end
      end

      assert_equal 0, HafapassTournamentBinding.count

      # Default READ COMMITTED observes the committed legacy 2025-maroon row and refuses binding until reconciled.
      error = assert_raises(ActiveRecord::StatementInvalid) { bind(bound_2025) }
      assert_includes error.message, "Unreconciled bundled archive champion for year 2025"

      # Reconciling marks the bundled row inferred; default READ COMMITTED binding then succeeds.
      assert_equal({ reconciled: 1 }, Audit::ChampionProvenance.reconcile!(db))
      binding = bind(bound_2025)

      # Later mutable binding updates (sync_enabled / outage_masked_at) remain allowed in stricter isolations.
      [ "REPEATABLE READ", "SERIALIZABLE" ].each_with_index do |isolation, idx|
        with_pg_session(db) do |updater|
          updater.exec("BEGIN ISOLATION LEVEL #{isolation}")
          updater.exec_params(
            "UPDATE hafapass_tournament_bindings SET sync_enabled = $1 WHERE id = $2",
            [ idx.even?, binding.id ]
          )
          updater.exec("COMMIT")
        end
      end
      assert_equal false, binding.reload.sync_enabled
    end
  end

  test "system A-to-B-to-A return acquires archive year lock before auditing against a concurrent sibling binding" do
    with_migrated_schema do |db|
      staff = User.create!(email: "race-ab-staff@example.test", first_name: "Rae", last_name: "Staff", role: "admin")
      season_a = season("Synthetic Race 2024 A", 2024)
      season_b = season("Synthetic Race 2024 B", 2024)
      season_c = season("Synthetic Race 2024 C", 2024)

      champion = Audit::Context.with(actor: staff) do
        TournamentChampion.create!(
          tournament: season_a, year: 2024, slug: "2024-gold", source: "Tournament archive",
          champion_label: "Class of 2020", mvp_name: "Synthetic Race MVP"
        )
      end
      Audit::Context.with(actor: staff) { champion.update!(tournament: season_b) }

      with_pg_session(db) do |binder|
        binder.exec("BEGIN")
        binder.exec_params(<<~SQL, [ season_c.id ])
          INSERT INTO hafapass_tournament_bindings (tournament_id, external_event_id, created_at, updated_at)
          VALUES ($1, 'synthetic-race-ab-2024', now(), now())
        SQL

        # Because system B->A return is classified unconfirmed before append, it must take the archive year lock
        # and fail closed rather than auditing unredacted while season_c's binding is uncommitted.
        error = assert_raises(ActiveRecord::LockWaitTimeout) do
          Audit::Context.with(actor: nil) { champion.update!(tournament: season_a) }
        end
        assert_includes error.message, "Concurrent audit privacy topology change"
        binder.exec("COMMIT")
      end

      # Once the binding commits, retrying the system B->A return audits privately on both images immediately.
      Audit::Context.with(actor: nil) { champion.reload.update!(tournament: season_a) }
      event = audit_for("TournamentChampion", champion.id)
      assert_equal({ "linked_private" => true }, event.metadata_json)
      refute event.before_json.key?("mvp_name")
      refute event.after_json.key?("mvp_name")
      refute_includes event.api_json.to_json, "Synthetic Race MVP"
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

  test "ensure_trigger repairs mismatched trigger definitions under bounded locks and keeps legacy and v9 fast paths lock-free" do
    # Legacy v8 fast path avoids table locks while hot-row writes are active.
    with_migrated_schema(PRE_LINK_BASE) do |db|
      tournament_id = db.select_value(<<~SQL)
        INSERT INTO tournaments (name, year, start_date, end_date, status, created_at, updated_at)
        VALUES ('Legacy V8 Fast Path', 2027, '2027-07-01', '2027-07-15', 'upcoming', now(), now()) RETURNING id
      SQL
      home, away = db.select_values(<<~SQL)
        INSERT INTO teams (tournament_id, display_name, class_year_label, created_at, updated_at)
        VALUES (#{tournament_id}, 'V8 Home', '2020', now(), now()),
               (#{tournament_id}, 'V8 Away', '2021', now(), now()) RETURNING id
      SQL
      game_id = db.select_value(<<~SQL)
        INSERT INTO games (tournament_id, home_team_id, away_team_id, start_time, status, created_at, updated_at)
        VALUES (#{tournament_id}, #{home}, #{away}, now(), 'live', now(), now()) RETURNING id
      SQL

      with_pg_session(db) do |other|
        other.exec("BEGIN")
        other.exec_params("UPDATE teams SET display_name = 'V8 Contending Team' WHERE id = $1", [ home ])
        other.exec_params("UPDATE games SET home_score = 12 WHERE id = $1", [ game_id ])
        Audit::DatabaseTriggers.install!(db)
        other.exec("COMMIT")
      end
    end

    # v9 detects wrong events, wrong columns, wrong args/WHEN, disabled state, and stays lock-free on exact matches.
    with_migrated_schema do |db|
      tournament = season("Trigger Verify", 2027)
      home = team(tournament, "Verify Home")
      away = team(tournament, "Verify Away")
      game = tournament.games.create!(home_team: home, away_team: away, start_time: Time.current, status: "live")

      # 1. Correct v9 definitions take the fast path while hot team/game writes are in flight.
      with_pg_session(db) do |other|
        other.exec("BEGIN")
        other.exec_params("UPDATE teams SET display_name = 'Fast Path Team' WHERE id = $1", [ home.id ])
        other.exec_params("UPDATE games SET home_score = 44 WHERE id = $1", [ game.id ])
        Audit::DatabaseTriggers.install!(db)
        other.exec("COMMIT")
      end

      # 2. Wrong events (AFTER INSERT only instead of AFTER INSERT OR UPDATE) are detected and repaired.
      db.execute("DROP TRIGGER fd_audit_capture ON teams")
      db.execute("CREATE TRIGGER fd_audit_capture AFTER INSERT ON teams FOR EACH ROW EXECUTE FUNCTION fd_audit_capture('Team')")
      before_count = AuditEvent.where(record_type: "Team", record_id: home.id, action: "update").count
      home.update!(display_name: "Missed Update")
      assert_equal before_count, AuditEvent.where(record_type: "Team", record_id: home.id, action: "update").count

      # Bounded NOWAIT lock fails closed while another writer holds teams.
      with_pg_session(db) do |other|
        other.exec("BEGIN")
        other.exec_params("UPDATE teams SET display_name = 'Blocking Repair' WHERE id = $1", [ away.id ])
        started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
        error = assert_raises(ActiveRecord::LockWaitTimeout) { Audit::DatabaseTriggers.install!(db) }
        assert_includes error.message, 'could not obtain lock on relation "teams"'
        assert_operator Process.clock_gettime(Process::CLOCK_MONOTONIC) - started, :<, 4
        other.exec("COMMIT")
      end

      # Once unblocked, install! repairs the trigger and restores UPDATE capture.
      Audit::DatabaseTriggers.install!(db)
      home.update!(display_name: "Captured After Repair")
      assert_equal "Captured After Repair", audit_for("Team", home.id).after_json["display_name"]

      # 3. Wrong column-specific trigger (OF status instead of OF roster_publication_policy) is detected and repaired.
      db.execute("DROP TRIGGER fd_audit_publication_policy_origin ON tournaments")
      db.execute("CREATE TRIGGER fd_audit_publication_policy_origin BEFORE UPDATE OF status ON tournaments FOR EACH ROW EXECUTE FUNCTION fd_audit_publication_policy_origin()")
      Audit::DatabaseTriggers.install!(db)
      db.execute("UPDATE tournaments SET roster_publication_policy = 'legacy_public' WHERE id = #{tournament.id}")
      assert_equal "explicit", db.select_value("SELECT roster_publication_policy_origin FROM tournaments WHERE id = #{tournament.id}")

      # 4. Unexpected WHEN predicate or wrong trigger argument is detected and repaired.
      db.execute("DROP TRIGGER fd_audit_capture ON teams")
      db.execute("CREATE TRIGGER fd_audit_capture AFTER INSERT OR UPDATE ON teams FOR EACH ROW WHEN (false) EXECUTE FUNCTION fd_audit_capture('Team')")
      Audit::DatabaseTriggers.install!(db)
      home.update!(display_name: "Captured After WHEN Repair")
      assert_equal "Captured After WHEN Repair", audit_for("Team", home.id).after_json["display_name"]

      db.execute("DROP TRIGGER fd_audit_capture ON teams")
      db.execute("CREATE TRIGGER fd_audit_capture AFTER INSERT OR UPDATE ON teams FOR EACH ROW EXECUTE FUNCTION fd_audit_capture('WrongType')")
      Audit::DatabaseTriggers.install!(db)
      home.update!(display_name: "Captured After Arg Repair")
      assert_equal "Team", AuditEvent.order(:id).last!.record_type

      # 5. Disabled trigger fails closed with bounded repair instructions.
      db.execute("ALTER TABLE teams DISABLE TRIGGER fd_audit_capture")
      error = assert_raises(ActiveRecord::MigrationError) { Audit::DatabaseTriggers.install!(db) }
      assert_includes error.message, "Unexpected trigger state"
      assert_includes error.message, "teams.fd_audit_capture"
      db.execute("ALTER TABLE teams ENABLE TRIGGER fd_audit_capture")
      Audit::DatabaseTriggers.install!(db)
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
