require "test_helper"

class P217MappingFloorModelsTest < ActiveSupport::TestCase
  setup do
    @tournament = Tournament.create!(
      name: "P217 Models Cup",
      year: 2027,
      start_date: Date.new(2027, 7, 1),
      end_date: Date.new(2027, 7, 20),
      status: "upcoming"
    )
    @other_tournament = Tournament.create!(
      name: "P217 Other Cup",
      year: 2028,
      start_date: Date.new(2028, 7, 1),
      end_date: Date.new(2028, 7, 20),
      status: "upcoming"
    )
    @team = @tournament.teams.create!(class_year_label: "2017", display_name: "Class of 2017")
    @away = @tournament.teams.create!(class_year_label: "2018", display_name: "Class of 2018")
    @other_team = @other_tournament.teams.create!(class_year_label: "2017", display_name: "Class of 2017")
  end

  test "binding enforces unique tournament and external event ID with privacy-first defaults and log filtering" do
    binding = HafapassTournamentBinding.create!(
      tournament: @tournament,
      external_event_id: "  hp-event-2027  "
    )

    assert_equal "hp-event-2027", binding.external_event_id
    assert_equal false, binding.sync_enabled
    assert_nil binding.outage_masked_at
    assert_nil binding.archived_at

    # Filter parameter logging covers :ciphertext and :candidate_snapshot_ciphertext.
    filter = ActiveSupport::ParameterFilter.new(Rails.application.config.filter_parameters)
    filtered = filter.filter(
      ciphertext: "secret-a",
      snapshot_ciphertext: "secret-b",
      candidate_snapshot_ciphertext: "secret-c",
      candidateSnapshotCiphertext: "secret-d",
      external_event_id: "hp-event-2027"
    )
    assert_equal "[FILTERED]", filtered[:ciphertext]
    assert_equal "[FILTERED]", filtered[:snapshot_ciphertext]
    assert_equal "[FILTERED]", filtered[:candidate_snapshot_ciphertext]
    assert_equal "[FILTERED]", filtered[:candidateSnapshotCiphertext]
    assert_equal "hp-event-2027", filtered[:external_event_id]

    refute_includes binding.attributes.keys, "snapshot_ciphertext"
    refute_includes binding.attributes.keys, "candidate_snapshot_ciphertext"
    refute HafapassTournamentBinding.new(tournament: @other_tournament, external_event_id: "x" * 65).valid?

    # Unique tournament and unique external_event_id.
    dup_tournament = HafapassTournamentBinding.new(tournament: @tournament, external_event_id: "hp-event-other")
    refute dup_tournament.valid?

    dup_event = HafapassTournamentBinding.new(tournament: @other_tournament, external_event_id: "hp-event-2027")
    refute dup_event.valid?

    blank_event = HafapassTournamentBinding.new(tournament: @other_tournament, external_event_id: "   ")
    refute blank_event.valid?

    # Bound tournament cannot be accidentally deleted while binding exists.
    refute @tournament.destroy
    assert @tournament.errors[:base].any?
  end

  test "team preserves exact unlinked display_name comparison and enforces external identity and source status" do
    # Exact case-sensitive comparison preserved for unlinked teams.
    same_name = @tournament.teams.build(class_year_label: "2017", display_name: "Class of 2017")
    refute same_name.valid?

    different_case = @tournament.teams.build(class_year_label: "2017", display_name: "class of 2017")
    assert different_case.valid?

    # Scoped validator allows linked peer to share display_name (DB contract gates actual persistence until HUB-M04).
    linked_same_name = @tournament.teams.build(
      class_year_label: "2017",
      display_name: "Class of 2017",
      hafapass_team_id: "hp-team-1",
      source_status: "active",
      source_display_name: "Class of 2017",
      source_class_year_label: "2017"
    )
    assert linked_same_name.valid?

    @team.update!(hafapass_team_id: "hp-team-unique", source_status: "withdrawn", mapping_conflict: true)
    assert_equal "withdrawn", @team.reload.source_status
    assert_equal true, @team.mapping_conflict

    dup_external = @other_tournament.teams.build(class_year_label: "2020", display_name: "Class of 2020", hafapass_team_id: "hp-team-unique")
    refute dup_external.valid?

    assert_raises(ActiveRecord::RecordNotUnique) do
      Team.transaction(requires_new: true) do
        @other_team.update_columns(hafapass_team_id: @team.hafapass_team_id)
      end
    end

    bad_status = @tournament.teams.build(class_year_label: "2020", display_name: "Class of 2020", source_status: "deleted")
    refute bad_status.valid?

    assert_raises(ActiveRecord::StatementInvalid) do
      Team.transaction(requires_new: true) do
        Team.connection.execute("UPDATE teams SET source_status = 'invalid' WHERE id = #{@team.id}")
      end
    end
  end

  test "roster entry uses lower(btrim(name)) on unlinked peers, global expected_hafapass_player_id uniqueness, and privacy defaults" do
    staff = User.create!(email: "publisher@example.test", first_name: "Pat", last_name: "Staff", role: "staff")
    entry = @team.roster_entries.create!(name: "Juan Cruz")

    assert_equal true, entry.publication_hold
    assert_equal "private", entry.publication_status
    assert_nil entry.clearance_status
    assert_nil entry.erased_at
    assert_equal false, entry.mapping_conflict
    assert_nil entry.published_at
    assert_nil entry.published_by_id

    # Raw SQL row with surrounding whitespace still collides via lower(btrim(name)) on unlinked peers.
    RosterEntry.connection.execute(<<~SQL)
      INSERT INTO roster_entries (team_id, name, created_at, updated_at)
      VALUES (#{@away.id}, '  Maria Santos  ', NOW(), NOW())
    SQL
    colliding = @away.roster_entries.build(name: "maria santos")
    refute colliding.valid?
    assert_includes colliding.errors[:name], "has already been taken"

    db = RosterEntry.connection
    unicode = "  İLÅ  "
    variant = db.select_value("SELECT lower(btrim(#{db.quote(unicode)}))")
    @away.roster_entries.create!(name: unicode)
    refute @away.roster_entries.build(name: variant).valid?
    assert_raises(ActiveRecord::RecordNotUnique) do
      RosterEntry.transaction(requires_new: true) do
        db.execute("INSERT INTO roster_entries (team_id, name, created_at, updated_at) VALUES (#{@away.id}, #{db.quote(variant)}, NOW(), NOW())")
      end
    end

    # Scoped validator allows a linked entry with the same name as an unlinked entry.
    linked_peer = @team.roster_entries.build(name: "juan cruz", expected_hafapass_player_id: "hp-player-1")
    assert linked_peer.valid?

    entry.update!(
      expected_hafapass_player_id: "hp-player-global",
      source_status: "active",
      clearance_status: "cleared",
      publication_hold: false,
      publication_status: "published",
      published_at: Time.current,
      published_by: staff
    )
    assert_equal staff.id, entry.reload.published_by_id

    # Globally unique expected_hafapass_player_id across teams and tournaments.
    dup_global = @other_team.roster_entries.build(name: "Different Name", expected_hafapass_player_id: "hp-player-global")
    refute dup_global.valid?
    assert_raises(ActiveRecord::RecordNotUnique) do
      RosterEntry.transaction(requires_new: true) do
        db.execute(<<~SQL)
          INSERT INTO roster_entries (team_id, name, expected_hafapass_player_id, created_at, updated_at)
          VALUES (#{@other_team.id}, 'Different Name', 'hp-player-global', NOW(), NOW())
        SQL
      end
    end

    # Explicit staff actor nullifies cleanly if user is removed.
    staff.destroy!
    assert_nil entry.reload.published_by_id

    # Check constraints reject invalid status/clearance/publication values at DB layer.
    assert_raises(ActiveRecord::StatementInvalid) do
      RosterEntry.transaction(requires_new: true) do
        RosterEntry.connection.execute("UPDATE roster_entries SET clearance_status = 'unknown' WHERE id = #{entry.id}")
      end
    end
  end

  test "mapped highlights enforce arrays and explicit champion association while preserving legacy text" do
    entry = @team.roster_entries.create!(name: "Top Scorer")
    game = @tournament.games.create!(
      home_team: @team,
      away_team: @away,
      start_time: Time.current,
      top_performers_json: [ { "playerName" => "Top Scorer", "statLine" => "25 pts" } ]
    )
    assert_equal [], game.top_performer_entries_json

    game.top_performer_entries_json = [ { "roster_entry_id" => entry.id, "metric" => "points", "value" => 25 } ]
    assert game.valid?
    game.save!

    game.top_performer_entries_json = { "roster_entry_id" => entry.id }
    refute game.valid?

    assert_raises(ActiveRecord::StatementInvalid) do
      Game.transaction(requires_new: true) do
        Game.connection.execute("UPDATE games SET top_performer_entries_json = '{}'::jsonb WHERE id = #{game.id}")
      end
    end

    champion = TournamentChampion.create!(
      tournament: @tournament,
      year: 2027,
      champion_label: "Class of 2017",
      mvp_name: "Top Scorer"
    )
    assert_equal [], champion.mvp_entries_json

    champion.mvp_entries_json = [ { "roster_entry_id" => entry.id, "role" => "mvp" }, { "roster_entry_id" => entry.id, "role" => "notable" } ]
    assert champion.valid?
    champion.save!

    champion.tournament_inferred_from_year = true
    refute champion.valid?

    champion.tournament = nil
    refute champion.valid?

    assert_raises(ActiveRecord::StatementInvalid) do
      TournamentChampion.transaction(requires_new: true) do
        champion.update_columns(tournament_id: nil)
      end
    end

    assert_raises(ActiveRecord::StatementInvalid) do
      TournamentChampion.transaction(requires_new: true) do
        TournamentChampion.connection.execute("UPDATE tournament_champions SET mvp_entries_json = '\"bad\"'::jsonb WHERE id = #{champion.id}")
      end
    end
  end
end
