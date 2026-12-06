require "test_helper"

class P217AuditPrivacyRaceTest < ActiveSupport::TestCase
  test "binding and audited writer serialize without waiting on each other" do
    with_sessions do |writer, binder|
      writer.exec("BEGIN")
      season = insert_season(writer)
      insert_team(writer, season)

      # The team's audited INSERT is uncommitted and holds the shared barrier.
      assert_raises(PG::LockNotAvailable) { insert_binding(binder, season) }
      writer.exec("ROLLBACK")

      binder.exec("BEGIN")
      bound = insert_season(binder, "Binding fixture")
      insert_binding(binder, bound)
      writer.exec("BEGIN")
      unbound = insert_season(writer)
      assert_raises(PG::LockNotAvailable) { insert_team(writer, unbound) }
      writer.exec("ROLLBACK")
      binder.exec("ROLLBACK")

      writer.exec("BEGIN")
      unbound = insert_season(writer)
      team = insert_team(writer, unbound)
      result = writer.exec_params(<<~SQL, [ team ])
        SELECT after_json->>'display_name' FROM audit_events
        WHERE record_type = 'Team' AND record_id = $1 AND action = 'create'
      SQL
      assert_equal "Synthetic concurrent team", result.getvalue(0, 0)
    end
  end

  test "repeatable-read audited writer cannot log an image using stale privacy topology" do
    with_sessions do |writer, topology|
      writer.exec("BEGIN ISOLATION LEVEL REPEATABLE READ")
      season = insert_season(writer)
      topology.exec("SELECT fd_audit_privacy_barrier(true)")

      assert_raises(PG::TRSerializationFailure) { insert_team(writer, season) }
    end
  end

  test "v9 reinstallation keeps working while a writer holds source and audit table locks" do
    with_sessions do |writer, _|
      writer.exec("BEGIN")
      writer.exec("LOCK TABLE roster_entries, audit_events IN ROW EXCLUSIVE MODE")

      Audit::DatabaseTriggers.install!

      season = insert_season(writer)
      team = insert_team(writer, season)
      result = writer.exec_params(<<~SQL, [ team ])
        SELECT after_json->>'display_name' FROM audit_events
        WHERE record_type = 'Team' AND record_id = $1 AND action = 'create'
      SQL
      assert_equal "Synthetic concurrent team", result.getvalue(0, 0)
    end
  end

  private

  def with_sessions
    config = ActiveRecord::Base.connection.raw_connection.conninfo_hash.slice(
      :host, :port, :dbname, :user, :password, :sslmode
    )
    writer = PG.connect(config)
    other = PG.connect(config)
    [ writer, other ].each { |session| session.exec("SET statement_timeout = '5s'") }
    yield writer, other
  ensure
    writer&.close
    other&.close
  end

  def insert_season(session, name = "Concurrent fixture")
    session.exec_params(<<~SQL, [ name ]).getvalue(0, 0)
      INSERT INTO tournaments (name, year, start_date, end_date, status, created_at, updated_at)
      VALUES ($1, 2027, '2027-07-01', '2027-07-15', 'upcoming', now(), now()) RETURNING id
    SQL
  end

  def insert_team(session, tournament)
    session.exec_params(<<~SQL, [ tournament ]).getvalue(0, 0)
      INSERT INTO teams (tournament_id, display_name, class_year_label, created_at, updated_at)
      VALUES ($1, 'Synthetic concurrent team', '2020', now(), now()) RETURNING id
    SQL
  end

  def insert_binding(session, tournament)
    session.exec_params(<<~SQL, [ tournament ])
      INSERT INTO hafapass_tournament_bindings (tournament_id, external_event_id, created_at, updated_at)
      VALUES ($1, 'p217-concurrent-fixture', now(), now())
    SQL
  end
end
