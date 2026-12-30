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
    @binding = HafapassTournamentBinding.create!(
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
    Audit::Context.with(actor: @actor, reason: "  sYnThEtIc TeXt  ", route_path: "/sYnThEtIc TeXt",
      request_id: "sYnThEtIc TeXt", action_override: "sYnThEtIc TeXt") do
      roster.update!(expected_hafapass_player_id: "p217-identity-101", clearance_status: "cleared", publication_hold: false)
    end
    link_event = AuditEvent.where(record_type: "RosterEntry", record_id: roster.id.to_s, action: "update").order(:id).last
    assert_equal "Roster entry ##{roster.id}", link_event.record_label
    assert_equal "User updated Roster entry ##{roster.id}", link_event.summary
    assert_equal [ "user", @actor.id, "update" ], [ link_event.actor_type, link_event.actor_id, link_event.action ]
    assert_no_identifying_roster_fields(link_event, "Juan Prelink", "JP", "J11X")
    assert_private(link_event, %w[id team_id], "sYnThEtIc TeXt", "p217-identity-101", "cleared")

    # Name-only edit on linked player still audits the update without leaking old or new name.
    assert_difference("AuditEvent.count", 1) do
      roster.update!(name: "Juan Renamed", nickname: "JR", jersey_number: "J99X")
    end
    rename_event = AuditEvent.last
    assert_no_identifying_roster_fields(rename_event, "Juan Prelink", "Juan Renamed", "JP", "JR", "J99X")

    # Transition from linked -> unlinked STILL redacts BOTH images, label, and summary.
    roster.update!(expected_hafapass_player_id: nil)
    unlink_event = AuditEvent.last
    assert_no_identifying_roster_fields(unlink_event, "Juan Renamed", "JR", "J99X")
    assert_private(unlink_event, %w[id team_id], "p217-identity-101")
    roster.update!(sort_order: 5)
    assert_private(AuditEvent.last, %w[id team_id], "Juan Renamed")

    # Pre-link history remains intact and append-only.
    assert_equal "Juan Prelink", prelink_event.reload.after_json["name"]

    # Bound tournament roster entry without expected_hafapass_player_id is ALSO private (including on team cascade delete).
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

    HafapassTournamentBinding.create!(tournament: later_bound, external_event_id: "hp-event-later-2028")

    Audit::Context.with(actor: @actor) do
      stat.update!(points: 20, notes: "Elena scored 20")
    end
    update_event = AuditEvent.where(record_type: "PlayerGameStat", record_id: stat.id.to_s, action: "update").last
    assert_equal "Player stat ##{stat.id} (Game ##{game.id})", update_event.record_label
    assert_equal "User updated Player stat ##{stat.id} (Game ##{game.id})", update_event.summary
    assert_private(update_event, %w[id game_id roster_entry_id team_id], "Elena scored 20")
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

    Audit::Context.with(reason: "Private Scorer reason") do
      b_game.update!(
        notes: "Private Scorer notes", status_note: "Private Scorer status",
        top_performers_json: [ { "playerName" => "Private Scorer Updated", "statLine" => "31 pts" } ],
        top_performer_entries_json: [ { "roster_entry_id" => b_player.id, "metric" => "points", "value" => 31 } ]
      )
    end
    update_event = AuditEvent.where(record_type: "Game", record_id: b_game.id.to_s, action: "update").last
    refute update_event.before_json.key?("top_performers_json")
    refute update_event.after_json.key?("top_performers_json")
    refute update_event.before_json.key?("top_performer_entries_json")
    refute update_event.after_json.key?("top_performer_entries_json")
    refute_includes update_event.api_json.to_json, "Private Scorer"
    assert_nil update_event.reason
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
    Audit::Context.with(reason: "Ambiguous Secret reason") { ambiguous_null.update!(year: 2025) }
    move_year_event = AuditEvent.where(record_type: "TournamentChampion", record_id: ambiguous_null.id.to_s, action: "update").last
    assert_champion_highlights_stripped(move_year_event, "Ambiguous Secret")
    ambiguous_null.update!(mvp_note: "Ambiguous Secret remains private")
    assert_champion_highlights_stripped(AuditEvent.last, "Ambiguous Secret")
  end

  test "ordinary unlinked champion updates keep protected_context strictly false, preserving metadata and redacted-change detection" do
    champion = TournamentChampion.create!(
      tournament: @unbound_tournament, year: 2025, slug: "2025-ordinary-unlinked",
      source: "admin_confirmed", champion_label: "Class of 2015",
      source_url: "https://example.test/archive?signature=old-sig", notes: "Original"
    )

    Audit::Context.with(
      actor: @actor, reason: "Routine citation fix", request_id: "req-unlinked-42",
      http_method: "PATCH", route_path: "/api/v1/admin/tournaments/#{@unbound_tournament.id}/champions/#{champion.id}",
      ip_address: "127.0.0.1"
    ) do
      champion.update!(source_url: "https://example.test/archive?signature=new-sig", notes: "Updated")
    end

    event = AuditEvent.where(record_type: "TournamentChampion", record_id: champion.id.to_s, action: "update").order(:id).last!
    assert_equal({}, event.metadata_json)
    assert_equal "admin", event.actor_role
    assert_equal "Routine citation fix", event.reason
    assert_equal "req-unlinked-42", event.request_id
    assert_equal "PATCH", event.http_method
    assert_equal "/api/v1/admin/tournaments/#{@unbound_tournament.id}/champions/#{champion.id}", event.route_path
    assert_equal "127.0.0.1", event.ip_address
    assert_equal "[Redacted]", event.before_json["source_url"]
    assert_equal "[Redacted · changed]", event.after_json["source_url"]
    assert_equal "Updated", event.after_json["notes"]
  end

  test "binding audit allowlists config, ignores future refresh churn and refuses removal or reset" do
    binding_create = AuditEvent.where(record_type: "HafapassTournamentBinding", record_id: @binding.id.to_s, action: "create").last
    assert_equal "schedule", binding_create.area
    assert_equal @bound_tournament.id, binding_create.tournament_id
    safe_keys = %w[archived_at created_at id outage_masked_at sync_enabled tournament_id updated_at]
    assert_equal safe_keys, binding_create.after_json.keys.sort

    db = ActiveRecord::Base.connection
    db.execute("ALTER TABLE hafapass_tournament_bindings ADD COLUMN future_ciphertext text")
    assert_no_difference("AuditEvent.count") do
      db.execute("UPDATE hafapass_tournament_bindings SET future_ciphertext = 'synthetic omitted' WHERE id = #{@binding.id}")
    end
    Audit::Context.with(reason: "synthetic omitted") { @binding.update!(outage_masked_at: Time.current, sync_enabled: true) }
    mask_event = AuditEvent.last
    assert_equal safe_keys, mask_event.before_json.keys.sort
    assert_equal safe_keys, mask_event.after_json.keys.sort
    refute_includes mask_event.api_json.to_json, "synthetic omitted"

    [
      "DELETE FROM hafapass_tournament_bindings WHERE id = #{@binding.id}",
      "TRUNCATE hafapass_tournament_bindings",
      "UPDATE hafapass_tournament_bindings SET tournament_id = #{@unbound_tournament.id} WHERE id = #{@binding.id}",
      "UPDATE hafapass_tournament_bindings SET external_event_id = 'other-event' WHERE id = #{@binding.id}"
    ].each do |command|
      assert_raises(ActiveRecord::StatementInvalid) { db.transaction(requires_new: true) { db.execute(command) } }
    end

    redacted = Audit::Redactor.call({ "snapshot_ciphertext" => "synthetic a", "candidate_snapshot_ciphertext" => "synthetic b", "ok" => "visible" })
    assert_equal({ "snapshot_ciphertext" => "[Redacted]", "candidate_snapshot_ciphertext" => "[Redacted]", "ok" => "visible" }, redacted)
  end

  test "trusted SQL stat insert and reparent keep only local ids and discard generic context" do
    db = ActiveRecord::Base.connection
    first = @bound_tournament.teams.create!(class_year_label: "2017", display_name: "First")
    second = @bound_tournament.teams.create!(class_year_label: "2018", display_name: "Second")
    unlinked = @unbound_tournament.teams.create!(class_year_label: "2019", display_name: "Third")
    other = @unbound_tournament.teams.create!(class_year_label: "2020", display_name: "Fourth")
    roster = first.roster_entries.create!(name: "  SYnTheTiC ordinary  ", nickname: "Ordinary marker")
    game = @bound_tournament.games.create!(home_team: first, away_team: second, start_time: Time.current)
    unlinked_game = @unbound_tournament.games.create!(home_team: unlinked, away_team: other, start_time: Time.current)

    db.execute(<<~SQL)
      SELECT set_config('app.audit_reason', ' SYnTheTiC ordinary ', true),
             set_config('app.audit_route_path', '/Ordinary marker', true),
             set_config('app.audit_operation_id', 'Ordinary marker', true),
             set_config('app.audit_actor_name', 'Ordinary marker', true),
             set_config('app.audit_actor_type', 'Ordinary marker', true),
             set_config('app.audit_actor_id', 'Ordinary marker', true),
             set_config('app.audit_action_override', 'Ordinary marker', true);
    SQL
    stat_id = db.select_value(<<~SQL)
      INSERT INTO player_game_stats (game_id, team_id, roster_entry_id, player_name_snapshot, jersey_number_snapshot,
        notes, points, created_at, updated_at)
      VALUES (#{game.id}, #{first.id}, #{roster.id}, ' SYnTheTiC ordinary ', 'Ordinary marker',
        'Ordinary marker', 47, now(), now()) RETURNING id
    SQL
    event = AuditEvent.last
    assert_private(event, %w[id game_id roster_entry_id team_id], "SYnTheTiC ordinary", "Ordinary marker")
    assert_equal [ "system", nil, "create" ], [ event.actor_type, event.actor_id, event.action ]

    db.execute("UPDATE roster_entries SET team_id = #{unlinked.id} WHERE id = #{roster.id}")
    roster_reparent = AuditEvent.last
    assert_equal "update", roster_reparent.action
    assert_equal({ "id" => roster.id, "team_id" => first.id }, roster_reparent.before_json)
    assert_equal({ "id" => roster.id, "team_id" => unlinked.id }, roster_reparent.after_json)
    assert_private(roster_reparent, %w[id team_id], "SYnTheTiC ordinary", "Ordinary marker")

    db.execute("UPDATE player_game_stats SET game_id = #{unlinked_game.id}, team_id = #{unlinked.id} WHERE id = #{stat_id}")
    stat_reparent = AuditEvent.last
    assert_equal "update", stat_reparent.action
    assert_equal({ "id" => stat_id, "game_id" => game.id, "team_id" => first.id, "roster_entry_id" => roster.id }, stat_reparent.before_json)
    assert_equal({ "id" => stat_id, "game_id" => unlinked_game.id, "team_id" => unlinked.id, "roster_entry_id" => roster.id }, stat_reparent.after_json)
    assert_private(stat_reparent, %w[id game_id roster_entry_id team_id], "SYnTheTiC ordinary", "Ordinary marker")

    db.execute("DELETE FROM games WHERE id = #{unlinked_game.id}")
    assert_nil PlayerGameStat.find_by(id: stat_id)
    stat_delete = AuditEvent.last
    assert_equal "delete", stat_delete.action
    assert_private(stat_delete, %w[id game_id roster_entry_id team_id], "SYnTheTiC ordinary", "Ordinary marker")
  end

  private

  def assert_private(event, allowed_keys, *forbidden_terms)
    images = case event.action
    when "create"
      assert_equal({}, event.before_json)
      refute_empty event.after_json
      [ event.after_json ]
    when "delete"
      refute_empty event.before_json
      assert_equal({}, event.after_json)
      [ event.before_json ]
    else
      refute_empty event.before_json
      refute_empty event.after_json
      [ event.before_json, event.after_json ]
    end

    images.each do |image|
      assert_equal allowed_keys.sort, image.keys.sort
      assert image.values.all? { |value| value.is_a?(Integer) || value.nil? }
    end
    assert_equal({ "linked_private" => true }, event.metadata_json)
    %w[reason actor_name actor_email actor_role request_id http_method route_path ip_address].each do |field|
      assert_nil event.public_send(field)
    end
    forbidden_terms.each { |term| refute_includes event.api_json.to_json, term }
  end

  def assert_no_identifying_roster_fields(event, *forbidden_terms)
    assert_private(event, %w[id team_id], *forbidden_terms)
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
    assert_nil event.reason
  end
end
