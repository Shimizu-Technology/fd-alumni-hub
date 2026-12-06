require "test_helper"
require "rake"
require Rails.root.join("db/migrate/20261206002000_stage_hafapass_mapping_identities_and_highlights")
require Rails.root.join("db/migrate/20261206002100_backfill_unbound_tournament_publication_policy")
require Rails.root.join("db/migrate/20261206002200_upgrade_audit_capture_to_v9")
require Rails.root.join("db/post_deploy_migrate/20261206002300_contract_legacy_team_and_roster_name_indexes")

class P217MappingFloorMigrationsTest < ActiveSupport::TestCase
  test "HUB-M01 through HUB-M03 reverse cleanly with v8 audit compatibility and reapply with privacy-first defaults" do
    unbound = Tournament.create!(
      name: "Historical Unbound Cup",
      year: 2026,
      start_date: Date.new(2026, 7, 1),
      end_date: Date.new(2026, 7, 20),
      status: "completed",
      enable_player_stats: true,
      schedule_published_at: Time.current
    )
    home = unbound.teams.create!(class_year_label: "2016", display_name: "Class of 2016")
    away = unbound.teams.create!(class_year_label: "2017", display_name: "Class of 2017")
    player = home.roster_entries.create!(name: "Legacy Player", active: true)
    game = unbound.games.create!(
      home_team: home,
      away_team: away,
      start_time: Time.current,
      status: "final",
      home_score: 70,
      away_score: 65,
      top_performers_json: [ { "playerName" => "Legacy Player", "statLine" => "22 pts" } ]
    )
    champion = TournamentChampion.create!(
      tournament: unbound,
      year: 2026,
      champion_label: "Class of 2016",
      mvp_name: "Legacy Player",
      mvp_note: "22 pts in final",
      notes: "Legacy championship notes"
    )

    db = ActiveRecord::Base.connection

    db.transaction(requires_new: true) do
      ActiveRecord::Migration.suppress_messages do
        UpgradeAuditCaptureToV9.new.migrate(:down)
        # v8 audit capture must still work cleanly after rolling back HUB-M03.
        db.execute("UPDATE games SET venue = 'Rollback Gym V8' WHERE id = #{game.id}")
        assert AuditEvent.where(record_type: "Game", record_id: game.id.to_s, action: "update").exists?

        BackfillUnboundTournamentPublicationPolicy.new.migrate(:down)
        assert_equal "private", db.select_value("SELECT roster_publication_policy FROM tournaments WHERE id = #{unbound.id}")

        StageHafapassMappingIdentitiesAndHighlights.new.migrate(:down)
        refute db.table_exists?(:tournament_hafapass_bindings)
        refute db.column_exists?(:tournaments, :roster_publication_policy)
        refute db.column_exists?(:teams, :external_team_id)
        refute db.column_exists?(:roster_entries, :external_player_id)
        refute db.column_exists?(:games, :top_performer_entries_json)
        refute db.column_exists?(:tournament_champions, :mvp_entries_json)
        assert db.index_exists?(:teams, name: "index_teams_on_tournament_and_display_name")
        assert db.index_exists?(:roster_entries, name: "index_roster_entries_on_team_and_lower_name")

        # Audit capture must remain healthy after full rollback to pre-p2.17 schema.
        db.execute("UPDATE roster_entries SET nickname = 'LP' WHERE id = #{player.id}")
        db.execute("UPDATE games SET venue = 'Pre-p217 Gym' WHERE id = #{game.id}")
        db.execute("UPDATE tournament_champions SET notes = 'Pre-p217 note' WHERE id = #{champion.id}")
        assert AuditEvent.where(record_type: "RosterEntry", record_id: player.id.to_s, action: "update").exists?

        StageHafapassMappingIdentitiesAndHighlights.new.migrate(:up)
        assert db.table_exists?(:tournament_hafapass_bindings)
        assert_equal "private", db.select_value("SELECT roster_publication_policy FROM tournaments WHERE id = #{unbound.id}")
        assert_equal true, db.select_value("SELECT publication_hold FROM roster_entries WHERE id = #{player.id}")
        assert_equal "private", db.select_value("SELECT publication_status FROM roster_entries WHERE id = #{player.id}")
        assert_equal "[]", db.select_value("SELECT top_performer_entries_json::text FROM games WHERE id = #{game.id}")
        assert_equal "[]", db.select_value("SELECT mvp_entries_json::text FROM tournament_champions WHERE id = #{champion.id}")
        assert db.index_exists?(:teams, name: "index_teams_on_tournament_and_display_name")
        assert db.index_exists?(:teams, name: "index_teams_on_tournament_and_display_name_unlinked")
        assert db.index_exists?(:teams, name: "index_teams_on_external_team_id")
        assert db.index_exists?(:roster_entries, name: "index_roster_entries_on_team_and_lower_name")
        assert db.index_exists?(:roster_entries, name: "index_roster_entries_on_team_and_lower_name_unlinked")
        assert db.index_exists?(:roster_entries, name: "index_roster_entries_on_external_player_id")

        bound_id = db.select_value(<<~SQL).to_i
          INSERT INTO tournaments (name, year, start_date, end_date, status, enable_player_stats, schedule_published_at, created_at, updated_at)
          VALUES ('Bound 2027 Cup', 2027, '2027-07-01', '2027-07-20', 'upcoming', true, NOW(), NOW(), NOW())
          RETURNING id
        SQL
        db.execute(<<~SQL)
          INSERT INTO tournament_hafapass_bindings (tournament_id, external_event_id, created_at, updated_at)
          VALUES (#{bound_id}, 'hp-event-2027-backfill', NOW(), NOW())
        SQL

        BackfillUnboundTournamentPublicationPolicy.new.migrate(:up)
        assert_equal "legacy_public", db.select_value("SELECT roster_publication_policy FROM tournaments WHERE id = #{unbound.id}")
        assert_equal "private", db.select_value("SELECT roster_publication_policy FROM tournaments WHERE id = #{bound_id}")
        # Historical public flags never infer linked roster publication eligibility.
        assert_equal true, db.select_value("SELECT publication_hold FROM roster_entries WHERE id = #{player.id}")
        assert_equal "private", db.select_value("SELECT publication_status FROM roster_entries WHERE id = #{player.id}")
        assert_nil db.select_value("SELECT published_at FROM roster_entries WHERE id = #{player.id}")

        UpgradeAuditCaptureToV9.new.migrate(:up)
        db.execute("UPDATE roster_entries SET external_player_id = 'hp-player-v9-check' WHERE id = #{player.id}")
        event = AuditEvent.where(record_type: "RosterEntry", record_id: player.id.to_s).order(:id).last
        refute_includes event.api_json.to_json, "Legacy Player"
      end

      raise ActiveRecord::Rollback
    end
  ensure
    db&.clear_cache!
    Audit::DatabaseTriggers.install!
  end

  test "legacy release proof: pre-contract schema preserves legacy indexes, defaults, outgoing JSON, and audit readers" do
    db = ActiveRecord::Base.connection

    refute File.exist?(Rails.root.join("db/migrate/20261206002300_contract_legacy_team_and_roster_name_indexes.rb"))
    assert File.exist?(Rails.root.join("db/post_deploy_migrate/20261206002300_contract_legacy_team_and_roster_name_indexes.rb"))
    refute db.select_values("SELECT version FROM schema_migrations").include?("20261206002300")
    assert db.index_exists?(:teams, name: "index_teams_on_tournament_and_display_name")
    assert db.index_exists?(:roster_entries, name: "index_roster_entries_on_team_and_lower_name")

    # Simulate a pre-p2.17 process inserting rows using only legacy columns.
    tournament_id = db.select_value(<<~SQL).to_i
      INSERT INTO tournaments (name, year, start_date, end_date, status, created_at, updated_at)
      VALUES ('Legacy Process Cup', 2028, '2028-07-01', '2028-07-15', 'upcoming', NOW(), NOW())
      RETURNING id
    SQL
    home_id = db.select_value(<<~SQL).to_i
      INSERT INTO teams (tournament_id, class_year_label, display_name, created_at, updated_at)
      VALUES (#{tournament_id}, '2018', 'Class of 2018', NOW(), NOW())
      RETURNING id
    SQL
    away_id = db.select_value(<<~SQL).to_i
      INSERT INTO teams (tournament_id, class_year_label, display_name, created_at, updated_at)
      VALUES (#{tournament_id}, '2019', 'Class of 2019', NOW(), NOW())
      RETURNING id
    SQL
    roster_id = db.select_value(<<~SQL).to_i
      INSERT INTO roster_entries (team_id, name, jersey_number, created_at, updated_at)
      VALUES (#{home_id}, 'Carlos Santos', '7', NOW(), NOW())
      RETURNING id
    SQL
    game_id = db.select_value(<<~SQL).to_i
      INSERT INTO games (tournament_id, home_team_id, away_team_id, start_time, status, created_at, updated_at)
      VALUES (#{tournament_id}, #{home_id}, #{away_id}, NOW(), 'final', NOW(), NOW())
      RETURNING id
    SQL
    champion_id = db.select_value(<<~SQL).to_i
      INSERT INTO tournament_champions (tournament_id, year, slug, champion_label, status, created_at, updated_at)
      VALUES (#{tournament_id}, 2028, '2028-legacy-proof', 'Class of 2018', 'completed', NOW(), NOW())
      RETURNING id
    SQL

    tournament = Tournament.find(tournament_id)
    team = Team.find(home_id)
    roster_entry = RosterEntry.find(roster_id)
    game = Game.find(game_id)
    champion = TournamentChampion.find(champion_id)
    stat = PlayerGameStat.create!(game: game, team: team, roster_entry: roster_entry, points: 14)

    assert_equal "private", tournament.roster_publication_policy
    assert_equal true, roster_entry.publication_hold
    assert_equal "private", roster_entry.publication_status
    assert_equal [], game.top_performer_entries_json
    assert_equal [], champion.mvp_entries_json

    # Outgoing serializer names and shapes remain unchanged in p2.17.
    assert_equal "Legacy Process Cup", tournament.api_json[:name]
    assert_equal "Class of 2018", team.api_json(include_roster: true)[:displayName]
    assert_equal "Carlos Santos", team.api_json(include_roster: true).dig(:rosterEntries, 0, :name)
    assert_equal [], game.api_json[:topPerformers]
    assert_equal "Class of 2018", champion.api_json[:championLabel]
    assert_equal "Carlos Santos", stat.public_json[:playerName]

    # Existing audit readers and checkpoint verification remain valid.
    checkpoint = Audit::CheckpointService.create!
    assert checkpoint.present?
    assert Audit::CheckpointService.verify![:valid]
  end

  test "HUB-M04 contract refuses when replacement indexes are invalid and contracts safely once validated" do
    db = ActiveRecord::Base.connection
    tournament = Tournament.create!(
      name: "Contract Proof Cup",
      year: 2029,
      start_date: Date.new(2029, 7, 1),
      end_date: Date.new(2029, 7, 15),
      status: "upcoming"
    )

    # Guardrail 1: Refuse to contract if a replacement index is missing or invalid.
    db.transaction(requires_new: true) do
      ActiveRecord::Migration.suppress_messages do
        db.remove_index :roster_entries, name: "index_roster_entries_on_team_and_lower_name_unlinked"
        error = assert_raises(ActiveRecord::MigrationError) do
          ContractLegacyTeamAndRosterNameIndexes.new.migrate(:up)
        end
        assert_match(/index_roster_entries_on_team_and_lower_name_unlinked/, error.message)
        assert db.index_exists?(:teams, name: "index_teams_on_tournament_and_display_name")
        assert db.index_exists?(:roster_entries, name: "index_roster_entries_on_team_and_lower_name")
      end
      raise ActiveRecord::Rollback
    end

    # Guardrail 2: Apply contract when all 4 replacement indexes are valid, prove scoped uniqueness, and roll back cleanly.
    db.transaction(requires_new: true) do
      ActiveRecord::Migration.suppress_messages do
        ContractLegacyTeamAndRosterNameIndexes.new.migrate(:up)
        refute db.index_exists?(:teams, name: "index_teams_on_tournament_and_display_name")
        refute db.index_exists?(:roster_entries, name: "index_roster_entries_on_team_and_lower_name")
        assert db.index_exists?(:teams, name: "index_teams_on_tournament_and_display_name_unlinked")
        assert db.index_exists?(:teams, name: "index_teams_on_external_team_id")
        assert db.index_exists?(:roster_entries, name: "index_roster_entries_on_team_and_lower_name_unlinked")
        assert db.index_exists?(:roster_entries, name: "index_roster_entries_on_external_player_id")

        # Linked teams may share display_name with each other and with an unlinked team.
        unlinked_team = tournament.teams.create!(class_year_label: "2020", display_name: "Class of 2020")
        linked_team_a = tournament.teams.create!(class_year_label: "2020", display_name: "Class of 2020", external_team_id: "hp-team-a")
        linked_team_b = tournament.teams.create!(class_year_label: "2020", display_name: "Class of 2020", external_team_id: "hp-team-b")
        assert_equal 3, tournament.teams.where(display_name: "Class of 2020").count

        # Two unlinked teams still cannot share display_name.
        dup_unlinked_team = tournament.teams.build(class_year_label: "2020", display_name: "Class of 2020")
        refute dup_unlinked_team.valid?
        assert_raises(ActiveRecord::RecordNotUnique) do
          db.transaction(requires_new: true) do
            db.execute(<<~SQL)
              INSERT INTO teams (tournament_id, class_year_label, display_name, created_at, updated_at)
              VALUES (#{tournament.id}, '2020', 'Class of 2020', NOW(), NOW())
            SQL
          end
        end

        # Linked players may share name on the same team, while unlinked peers still enforce lower(btrim(name)).
        unlinked_team.roster_entries.create!(name: "Alex Cruz")
        unlinked_team.roster_entries.create!(name: "Alex Cruz", external_player_id: "hp-player-a")
        unlinked_team.roster_entries.create!(name: "Alex Cruz", external_player_id: "hp-player-b")
        assert_equal 3, unlinked_team.roster_entries.count

        dup_unlinked_player = unlinked_team.roster_entries.build(name: "  alex cruz  ")
        refute dup_unlinked_player.valid?
        assert_raises(ActiveRecord::RecordNotUnique) do
          db.transaction(requires_new: true) do
            db.execute(<<~SQL)
              INSERT INTO roster_entries (team_id, name, created_at, updated_at)
              VALUES (#{unlinked_team.id}, '  ALEX CRUZ  ', NOW(), NOW())
            SQL
          end
        end

        # Duplicate external IDs remain blocked across teams.
        assert_raises(ActiveRecord::RecordNotUnique) do
          db.transaction(requires_new: true) do
            db.execute(<<~SQL)
              INSERT INTO roster_entries (team_id, name, external_player_id, created_at, updated_at)
              VALUES (#{linked_team_a.id}, 'Another Name', 'hp-player-a', NOW(), NOW())
            SQL
          end
        end

        # Remove duplicate-name linked rows and prove HUB-M04 rolls back cleanly.
        linked_team_b.destroy!
        linked_team_a.destroy!
        unlinked_team.roster_entries.where.not(external_player_id: nil).delete_all
        ContractLegacyTeamAndRosterNameIndexes.new.migrate(:down)
        assert db.index_exists?(:teams, name: "index_teams_on_tournament_and_display_name")
        assert db.index_exists?(:roster_entries, name: "index_roster_entries_on_team_and_lower_name")
      end

      raise ActiveRecord::Rollback
    end
  ensure
    db&.clear_cache!
  end

  test "post_deploy rake task fails closed without explicit drain confirmation" do
    Rails.application.load_tasks unless Rake::Task.task_defined?("db:migrate:post_deploy")
    previous = ENV["CONFIRM_LEGACY_PROCESSES_DRAINED"]
    ENV.delete("CONFIRM_LEGACY_PROCESSES_DRAINED")

    error = assert_raises(SystemExit) do
      Rake::Task["db:migrate:post_deploy"].reenable
      Rake::Task["db:migrate:post_deploy"].invoke
    end
    refute_equal 0, error.status
  ensure
    ENV["CONFIRM_LEGACY_PROCESSES_DRAINED"] = previous
  end
end
