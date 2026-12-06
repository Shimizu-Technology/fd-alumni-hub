require "test_helper"

class AuditCaptureV9Test < ActiveSupport::TestCase
  setup do
    @actor = User.create!(email: "v9-auditor@example.test", first_name: "Ari", last_name: "Admin", role: "admin")
    @unbound_tournament = Tournament.create!(
      name: "Unbound Cup",
      year: 2025,
      start_date: Date.new(2025, 7, 1),
      end_date: Date.new(2025, 7, 15),
      status: "completed"
    )
    @bound_tournament = Tournament.create!(
      name: "Bound 2027 Cup",
      year: 2027,
      start_date: Date.new(2027, 7, 1),
      end_date: Date.new(2027, 7, 15),
      status: "upcoming"
    )
    @binding = TournamentHafapassBinding.create!(
      tournament: @bound_tournament,
      external_event_id: "hp-event-v9-2027"
    )
  end

  test "linked roster entries redact both images, labels, and summaries from either side while preserving pre-link history" do
    unbound_team = @unbound_tournament.teams.create!(class_year_label: "2016", display_name: "Class of 2016")

    # Pre-link creation on unbound tournament preserves normal pre-link history.
    roster = unbound_team.roster_entries.create!(name: "Juan Prelink", jersey_number: "J11X", position: "G", nickname: "JP")
    prelink_event = AuditEvent.where(record_type: "RosterEntry", record_id: roster.id.to_s, action: "create").last
    assert_equal "Juan Prelink", prelink_event.record_label
    assert_equal "Juan Prelink", prelink_event.after_json["name"]

    # Transition from unlinked -> linked redacts BOTH before and after images, label, and summary.
    Audit::Context.with(actor: @actor) do
      roster.update!(external_player_id: "hp-player-101")
    end
    link_event = AuditEvent.where(record_type: "RosterEntry", record_id: roster.id.to_s, action: "update").order(:id).last
    assert_equal "Roster entry ##{roster.id}", link_event.record_label
    assert_equal "Ari Admin updated Roster entry ##{roster.id}", link_event.summary
    assert_no_identifying_roster_fields(link_event, "Juan Prelink", "JP", "J11X")
    assert_nil link_event.before_json["external_player_id"]
    assert_equal "hp-player-101", link_event.after_json["external_player_id"]

    # Name-only edit on linked player still audits the update without leaking old or new name.
    assert_difference("AuditEvent.count", 1) do
      roster.update!(name: "Juan Renamed", nickname: "JR", jersey_number: "J99X")
    end
    rename_event = AuditEvent.last
    assert_no_identifying_roster_fields(rename_event, "Juan Prelink", "Juan Renamed", "JP", "JR", "J99X")

    # Transition from linked -> unlinked STILL redacts BOTH images, label, and summary.
    roster.update!(external_player_id: nil)
    unlink_event = AuditEvent.last
    assert_no_identifying_roster_fields(unlink_event, "Juan Renamed", "JR", "J99X")
    assert_equal "hp-player-101", unlink_event.before_json["external_player_id"]
    assert_nil unlink_event.after_json["external_player_id"]

    # Pre-link history remains intact and append-only.
    assert_equal "Juan Prelink", prelink_event.reload.after_json["name"]

    # Bound tournament roster entry without external_player_id is ALSO private (including on team cascade delete).
    bound_team = @bound_tournament.teams.create!(class_year_label: "2017", display_name: "Class of 2017")
    bound_player = bound_team.roster_entries.create!(name: "Private Bound Player", jersey_number: "J24X", nickname: "PBP")
    create_event = AuditEvent.where(record_type: "RosterEntry", record_id: bound_player.id.to_s, action: "create").last
    assert_no_identifying_roster_fields(create_event, "Private Bound Player", "PBP", "J24X")

    Team.where(id: bound_team.id).delete_all
    cascade_delete_event = AuditEvent.where(record_type: "RosterEntry", record_id: bound_player.id.to_s, action: "delete").last
    assert_equal @bound_tournament.id, cascade_delete_event.tournament_id
    assert_no_identifying_roster_fields(cascade_delete_event, "Private Bound Player", "PBP", "J24X")
  end

  test "linked player_game_stats redact both images, labels, and summaries while preserving pre-link history" do
    # First create an unbound tournament, record a stat (pre-link), then bind it and update/delete the stat.
    later_bound = Tournament.create!(
      name: "Later Bound Cup",
      year: 2028,
      start_date: Date.new(2028, 7, 1),
      end_date: Date.new(2028, 7, 15),
      status: "upcoming"
    )
    home = later_bound.teams.create!(class_year_label: "2017", display_name: "Class of 2017")
    away = later_bound.teams.create!(class_year_label: "2018", display_name: "Class of 2018")
    player = home.roster_entries.create!(name: "Elena Cruz", jersey_number: "12")
    game = later_bound.games.create!(home_team: home, away_team: away, start_time: Time.current, status: "final", home_score: 60, away_score: 50)

    stat = PlayerGameStat.create!(game: game, team: home, roster_entry: player, points: 16, notes: "Elena led scoring")
    prelink_event = AuditEvent.where(record_type: "PlayerGameStat", record_id: stat.id.to_s, action: "create").last
    assert_equal "Elena Cruz (Game ##{game.id})", prelink_event.record_label
    assert_equal "Elena Cruz", prelink_event.after_json["player_name_snapshot"]

    TournamentHafapassBinding.create!(tournament: later_bound, external_event_id: "hp-event-later-2028")

    Audit::Context.with(actor: @actor) do
      stat.update!(points: 20, notes: "Elena scored 20")
    end
    update_event = AuditEvent.where(record_type: "PlayerGameStat", record_id: stat.id.to_s, action: "update").last
    assert_equal "Player stat ##{stat.id} (Game ##{game.id})", update_event.record_label
    assert_equal "Ari Admin updated Player stat ##{stat.id} (Game ##{game.id})", update_event.summary
    assert_equal 16, update_event.before_json["points"]
    assert_equal 20, update_event.after_json["points"]
    refute update_event.before_json.key?("player_name_snapshot")
    refute update_event.after_json.key?("player_name_snapshot")
    refute update_event.before_json.key?("jersey_number_snapshot")
    refute update_event.after_json.key?("jersey_number_snapshot")
    refute update_event.before_json.key?("notes")
    refute update_event.after_json.key?("notes")
    refute_includes update_event.api_json.to_json, "Elena"

    # Raw SQL cascade delete of game still redacts stat delete event.
    Game.where(id: game.id).delete_all
    delete_event = AuditEvent.where(record_type: "PlayerGameStat", record_id: stat.id.to_s, action: "delete").last
    assert_equal later_bound.id, delete_event.tournament_id
    assert_equal "Player stat ##{stat.id} (Game ##{game.id})", delete_event.record_label
    refute delete_event.before_json.key?("player_name_snapshot")
    refute delete_event.before_json.key?("notes")
    refute_includes delete_event.api_json.to_json, "Elena"

    # Pre-link history remains untouched.
    assert_equal "Elena Cruz", prelink_event.reload.after_json["player_name_snapshot"]
  end

  test "linked games strip legacy and structured highlight fields from both images while unlinked games keep them" do
    # Unlinked game keeps highlights in audit.
    u_home = @unbound_tournament.teams.create!(class_year_label: "2015", display_name: "Class of 2015")
    u_away = @unbound_tournament.teams.create!(class_year_label: "2016", display_name: "Class of 2016")
    u_game = @unbound_tournament.games.create!(
      home_team: u_home, away_team: u_away, start_time: Time.current,
      top_performers_json: [ { "playerName" => "Unlinked Star", "statLine" => "30 pts" } ]
    )
    u_event = AuditEvent.where(record_type: "Game", record_id: u_game.id.to_s, action: "create").last
    assert_equal [ { "playerName" => "Unlinked Star", "statLine" => "30 pts" } ], u_event.after_json["top_performers_json"]

    # Bound tournament game strips both top_performers_json and top_performer_entries_json from both images.
    b_home = @bound_tournament.teams.create!(class_year_label: "2017", display_name: "Class of 2017")
    b_away = @bound_tournament.teams.create!(class_year_label: "2018", display_name: "Class of 2018")
    b_player = b_home.roster_entries.create!(name: "Private Scorer")
    b_game = @bound_tournament.games.create!(
      home_team: b_home, away_team: b_away, start_time: Time.current,
      top_performers_json: [ { "playerName" => "Private Scorer", "statLine" => "28 pts" } ],
      top_performer_entries_json: [ { "roster_entry_id" => b_player.id, "metric" => "points", "value" => 28 } ]
    )
    create_event = AuditEvent.where(record_type: "Game", record_id: b_game.id.to_s, action: "create").last
    refute create_event.after_json.key?("top_performers_json")
    refute create_event.after_json.key?("top_performer_entries_json")
    refute_includes create_event.api_json.to_json, "Private Scorer"

    b_game.update!(
      top_performers_json: [ { "playerName" => "Private Scorer Updated", "statLine" => "31 pts" } ],
      top_performer_entries_json: [ { "roster_entry_id" => b_player.id, "metric" => "points", "value" => 31 } ]
    )
    update_event = AuditEvent.where(record_type: "Game", record_id: b_game.id.to_s, action: "update").last
    refute update_event.before_json.key?("top_performers_json")
    refute update_event.after_json.key?("top_performers_json")
    refute update_event.before_json.key?("top_performer_entries_json")
    refute update_event.after_json.key?("top_performer_entries_json")
    refute_includes update_event.api_json.to_json, "Private Scorer"
  end

  test "linked and year-matched null-tournament champions fail closed and strip highlights and notes" do
    # 1. Unlinked champion in unbound year keeps MVP and notes.
    unbound_champ = TournamentChampion.create!(
      tournament: nil, year: 2025, slug: "2025-unbound-champ",
      champion_label: "Class of 2015", mvp_name: "Historic MVP", mvp_note: "25 pts", notes: "Historic note"
    )
    u_event = AuditEvent.where(record_type: "TournamentChampion", record_id: unbound_champ.id.to_s, action: "create").last
    assert_equal "Historic MVP", u_event.after_json["mvp_name"]
    assert_equal "Historic note", u_event.after_json["notes"]

    # 2. Directly linked tournament champion strips mvp_name, mvp_note, mvp_entries_json, and notes.
    bound_team = @bound_tournament.teams.create!(class_year_label: "2017", display_name: "Class of 2017")
    bound_player = bound_team.roster_entries.create!(name: "Secret MVP")
    direct_champ = TournamentChampion.create!(
      tournament: @bound_tournament, year: 2027, slug: "2027-direct-bound",
      champion_label: "Class of 2017",
      mvp_name: "Secret MVP", mvp_note: "30 pts in final",
      mvp_entries_json: [ { "roster_entry_id" => bound_player.id, "role" => "mvp" } ],
      notes: "Secret MVP carried the fourth quarter"
    )
    direct_event = AuditEvent.where(record_type: "TournamentChampion", record_id: direct_champ.id.to_s, action: "create").last
    assert_champion_highlights_stripped(direct_event, "Secret MVP")

    # Transitioning tournament_id from bound -> unbound strips BOTH images.
    direct_champ.update!(tournament: @unbound_tournament)
    unlink_champ_event = AuditEvent.where(record_type: "TournamentChampion", record_id: direct_champ.id.to_s, action: "update").last
    assert_champion_highlights_stripped(unlink_champ_event, "Secret MVP")

    # 3. Unambiguous null-tournament champion matching bound year (2027) fails closed.
    unambiguous_null = TournamentChampion.create!(
      tournament: nil, year: 2027, slug: "2027-null-unambiguous",
      champion_label: "Class of 2017", mvp_name: "Unambiguous Secret", mvp_note: "Finals MVP", notes: "Unambiguous Secret note"
    )
    unambiguous_event = AuditEvent.where(record_type: "TournamentChampion", record_id: unambiguous_null.id.to_s, action: "create").last
    assert_champion_highlights_stripped(unambiguous_event, "Unambiguous Secret")

    # 4. Ambiguous null-tournament champion (both an unbound and a bound tournament share year 2027) fails closed.
    Tournament.create!(
      name: "Second Unbound 2027 Cup", year: 2027,
      start_date: Date.new(2027, 8, 1), end_date: Date.new(2027, 8, 15), status: "upcoming"
    )
    ambiguous_null = TournamentChampion.create!(
      tournament: nil, year: 2027, slug: "2027-null-ambiguous",
      champion_label: "Class of 2018", mvp_name: "Ambiguous Secret", mvp_note: "Clutch", notes: "Ambiguous Secret note"
    )
    ambiguous_event = AuditEvent.where(record_type: "TournamentChampion", record_id: ambiguous_null.id.to_s, action: "create").last
    assert_champion_highlights_stripped(ambiguous_event, "Ambiguous Secret")

    # Moving a null-tournament champion from bound year 2027 to unbound year 2025 strips BOTH images.
    ambiguous_null.update!(year: 2025)
    move_year_event = AuditEvent.where(record_type: "TournamentChampion", record_id: ambiguous_null.id.to_s, action: "update").last
    assert_champion_highlights_stripped(move_year_event, "Ambiguous Secret")
  end

  test "binding audit uses non-secret config allowlist, ignores ciphertext and refresh churn, and redactor covers ciphertext" do
    binding_create = AuditEvent.where(record_type: "TournamentHafapassBinding", record_id: @binding.id.to_s, action: "create").last
    assert_equal "schedule", binding_create.area
    assert_equal @bound_tournament.id, binding_create.tournament_id
    assert_equal %w[archived_at created_at external_event_id id outage_masked_at sync_enabled tournament_id updated_at],
      binding_create.after_json.keys.sort

    # Updating ONLY lease, attempt, failure, snapshot, or candidate fields produces ZERO audit events.
    assert_no_difference("AuditEvent.count") do
      @binding.update!(
        snapshot_ciphertext: "enc:live-secret-snapshot",
        snapshot_revision: "rev-1",
        snapshot_fetched_at: Time.current,
        candidate_snapshot_ciphertext: "enc:candidate-secret-snapshot",
        candidate_snapshot_revision: "rev-2",
        candidate_snapshot_fetched_at: Time.current,
        refresh_lease_until: 5.minutes.from_now,
        refresh_lease_token: "lease-secret-token",
        last_attempt_at: Time.current,
        last_succeeded_at: Time.current,
        last_failure_at: Time.current,
        last_failure_code: "timeout",
        last_failure_message: "Upstream timed out",
        consecutive_failure_count: 2
      )
    end

    # Updating an allowlisted config/mask column DOES audit, without exposing ciphertext or churn columns.
    assert_difference("AuditEvent.count", 1) do
      @binding.update!(
        outage_masked_at: Time.current,
        sync_enabled: true,
        snapshot_ciphertext: "enc:rotated-secret-snapshot",
        candidate_snapshot_ciphertext: "enc:rotated-candidate-secret"
      )
    end
    mask_event = AuditEvent.last
    assert_equal false, mask_event.before_json["sync_enabled"]
    assert_equal true, mask_event.after_json["sync_enabled"]
    assert_nil mask_event.before_json["outage_masked_at"]
    assert_not_nil mask_event.after_json["outage_masked_at"]
    assert_equal %w[archived_at created_at external_event_id id outage_masked_at sync_enabled tournament_id updated_at],
      mask_event.before_json.keys.sort
    assert_equal %w[archived_at created_at external_event_id id outage_masked_at sync_enabled tournament_id updated_at],
      mask_event.after_json.keys.sort
    refute_includes mask_event.api_json.to_json, "secret"
    refute_includes mask_event.api_json.to_json, "lease"
    refute_includes mask_event.api_json.to_json, "timeout"

    # Deleting binding also uses allowlist and never leaks ciphertext.
    @binding.destroy!
    delete_event = AuditEvent.where(record_type: "TournamentHafapassBinding", record_id: @binding.id.to_s, action: "delete").last
    assert_equal %w[archived_at created_at external_event_id id outage_masked_at sync_enabled tournament_id updated_at],
      delete_event.before_json.keys.sort
    assert_equal({}, delete_event.after_json)
    refute_includes delete_event.api_json.to_json, "secret"

    # Defense-in-depth: fd_audit_redact also redacts ciphertext keys.
    redacted = Audit::Redactor.call({ "snapshot_ciphertext" => "enc:a", "candidate_snapshot_ciphertext" => "enc:b", "ok" => "visible" })
    assert_equal({ "snapshot_ciphertext" => "[Redacted]", "candidate_snapshot_ciphertext" => "[Redacted]", "ok" => "visible" }, redacted)

    # Checkpoint chain remains valid across pre-link and v9 events.
    Audit::CheckpointService.create!
    assert Audit::CheckpointService.verify![:valid]
  end

  private

  def assert_no_identifying_roster_fields(event, *forbidden_terms)
    %w[name nickname jersey_number position mapping_conflict_reason].each do |key|
      refute event.before_json.key?(key), "before_json leaked #{key}"
      refute event.after_json.key?(key), "after_json leaked #{key}"
    end
    serialized = event.api_json.to_json
    forbidden_terms.each do |term|
      refute_includes serialized, term, "Audit event leaked identifying term #{term.inspect}"
    end
  end

  def assert_champion_highlights_stripped(event, forbidden_term)
    %w[mvp_name mvp_note mvp_entries_json notes].each do |key|
      refute event.before_json.key?(key), "before_json leaked #{key}"
      refute event.after_json.key?(key), "after_json leaked #{key}"
    end
    refute_includes event.api_json.to_json, forbidden_term
  end
end
