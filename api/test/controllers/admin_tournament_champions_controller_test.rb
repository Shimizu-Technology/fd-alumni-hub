require "test_helper"

class AdminTournamentChampionsControllerTest < ActionDispatch::IntegrationTest
  setup do
    @admin = User.create!(email: "champion-admin@example.com", role: "admin")
    @editor = User.create!(email: "champion-editor@example.com", role: "viewer")
    @reader = User.create!(email: "champion-reader@example.com", role: "viewer")
    @confirmer = User.create!(email: "champion-confirmer@example.com", role: "viewer")
    @season = tournament("FD Alumni", 2087)
    @other = tournament("Other event", 2087)
    @first_class = cohort(2017)
    @second_class = cohort(2018)
    grant(@editor, @season, %w[view confirm_champions publish_recap])
    grant(@reader, @season, %w[view])
    grant(@confirmer, @season, %w[confirm_champions])
  end

  test "scoped confirmation creates, edits and removes records, syncing credits and scoped audit events" do
    post path, params: { champion: {
      bracket: "maroon", editionLabel: "Summer", championLabel: @first_class.display_name,
      runner_up_label: @second_class.display_name, score: "75–68", primary: false,
      position: 3, notes: "Verified final", tournament_id: @other.id, year: 1900
    } }, headers: headers(@editor), as: :json
    assert_response :created
    champion = response.parsed_body.fetch("champion")
    id = champion.fetch("id")
    assert_equal @season.id.to_s, champion["tournamentId"]
    assert_equal @season.year, champion["year"]
    assert_equal "Summer", champion["editionLabel"]
    assert_equal "completed", champion["status"]
    assert_equal "admin_confirmed", champion["source"]
    assert_equal false, champion["primary"]
    assert_equal 3, champion["position"]
    assert_equal [ @first_class.id ], TournamentChampion.find(id).class_cohort_ids

    get path, headers: headers(@reader)
    assert_response :ok
    assert_equal [ id ], response.parsed_body.fetch("champions").pluck("id")

    patch "#{path}/#{id}", params: { champion_label: @second_class.display_name, runnerUpLabel: nil },
      headers: headers(@editor), as: :json
    assert_response :ok
    assert_nil response.parsed_body.dig("champion", "runnerUpKey")
    assert_equal [ @second_class.id ], TournamentChampion.find(id).class_cohort_ids

    delete "#{path}/#{id}", headers: headers(@editor)
    assert_response :no_content
    assert_not TournamentChampion.exists?(id)
    assert_not TournamentChampionCredit.exists?(tournament_champion_id: id)

    events = AuditEvent.where(record_type: "TournamentChampion", record_id: id).order(:id)
    assert_equal %w[create update delete], events.pluck(:action)
    assert_equal [ @editor.id ], events.reorder(nil).distinct.pluck(:actor_id)
    assert_equal [ @season.id ], events.reorder(nil).distinct.pluck(:tournament_id)
  end

  test "ordinary empty and notes PATCH do not confirm an inferred champion; only explicit opt-in records private confirmation" do
    HafapassTournamentBinding.create!(tournament: @other, external_event_id: "other-edition")
    champion = TournamentChampion.create!(tournament: @season, tournament_inferred_from_year: true,
      year: @season.year, champion_label: "Class of 2017", mvp_name: "Private legacy MVP")

    # Ordinary empty PATCH leaves tournament_inferred_from_year true and emits no confirmation audit event.
    assert_no_difference("AuditEvent.where(record_type: 'TournamentChampion', record_id: champion.id).count") do
      patch "#{path}/#{champion.id}", params: { champion: {} }, headers: headers(@editor), as: :json
      assert_response :ok
    end
    assert champion.reload.tournament_inferred_from_year?

    # Notes-only PATCH and non-true confirm flags leave inferred provenance intact and retain conservative redaction.
    patch "#{path}/#{champion.id}", params: { champion: { notes: "Private edit note", confirmTournamentAssociation: false } },
      headers: headers(@editor), as: :json
    assert_response :ok
    assert champion.reload.tournament_inferred_from_year?
    notes_event = AuditEvent.where(record_type: "TournamentChampion", record_id: champion.id, action: "update").sole
    assert_equal({ "linked_private" => true }, notes_event.metadata_json)
    refute_includes notes_event.api_json.to_json, "Private legacy MVP"
    refute_includes notes_event.api_json.to_json, "Private edit note"

    # Non-boolean / non-true string values fail closed.
    patch "#{path}/#{champion.id}", params: { champion: { confirm_tournament_association: "1" } },
      headers: headers(@editor), as: :json
    assert_response :ok
    assert champion.reload.tournament_inferred_from_year?

    # View-only user cannot confirm even with the explicit opt-in flag.
    patch "#{path}/#{champion.id}", params: { champion: { confirmTournamentAssociation: true } },
      headers: headers(@reader), as: :json
    assert_response :forbidden
    assert champion.reload.tournament_inferred_from_year?

    # Deliberate authorized staff opt-in confirms same-season association with trusted user attribution.
    patch "#{path}/#{champion.id}", params: { champion: { confirmTournamentAssociation: true } },
      headers: headers(@editor), as: :json
    assert_response :ok
    refute champion.reload.tournament_inferred_from_year?
    event = AuditEvent.where(record_type: "TournamentChampion", record_id: champion.id, action: "tournament_confirmed").sole
    assert_equal [ "user", @editor.id, true ], [ event.actor_type, event.actor_id, event.metadata_json["linked_private"] ]
    assert_equal [ @season.id, true ], event.before_json.values_at("tournament_id", "tournament_inferred_from_year")
    assert_equal [ @season.id, false ], event.after_json.values_at("tournament_id", "tournament_inferred_from_year")
    refute_includes event.api_json.to_json, "Private legacy MVP"
    refute_includes event.api_json.to_json, "Private edit note"
  end

  test "reconciliation preserves deliberate staff same-season confirmation of a bundled champion in classified private scope" do
    season_2024 = tournament("Synthetic 2024 Open", 2024)
    bound_2024 = tournament("Synthetic 2024 Bound", 2024)
    grant(@editor, season_2024, %w[view confirm_champions])
    champion = TournamentChampion.create!(
      tournament: season_2024, tournament_inferred_from_year: true,
      year: 2024, slug: "2024-gold", source: "Tournament archive",
      champion_label: "Class of 2017", mvp_name: "Synthetic Private MVP", mvp_note: "Synthetic Private Note"
    )
    HafapassTournamentBinding.create!(tournament: bound_2024, external_event_id: "synthetic-2024-bound")

    # Ordinary notes PATCH does not confirm.
    patch "#{path(season_2024)}/#{champion.id}", params: { champion: { notes: "Synthetic unconfirmed note" } },
      headers: headers(@editor), as: :json
    assert_response :ok
    assert champion.reload.tournament_inferred_from_year?

    # Deliberate explicit confirmation via snake_case opt-in clears inferred provenance and survives reconciliation.
    patch "#{path(season_2024)}/#{champion.id}", params: { champion: { confirm_tournament_association: true } },
      headers: headers(@editor), as: :json
    assert_response :ok
    refute champion.reload.tournament_inferred_from_year?

    assert_equal({ reconciled: 0 }, Audit::ChampionProvenance.reconcile!)
    refute champion.reload.tournament_inferred_from_year?

    patch "#{path(season_2024)}/#{champion.id}", params: { champion: { notes: "Synthetic follow-up" } },
      headers: headers(@editor), as: :json
    assert_response :ok
    follow_up = AuditEvent.where(record_type: "TournamentChampion", record_id: champion.id, action: "update").order(:id).last!
    assert_equal({ "linked_private" => true }, follow_up.metadata_json)
    refute_includes follow_up.api_json.to_json, "Synthetic Private MVP"
    refute_includes follow_up.api_json.to_json, "Synthetic follow-up"
  end

  test "deliberate staff opt-in confirms an unreconciled bundled row while ordinary PATCH does not" do
    season_2025 = tournament("Synthetic 2025 Open", 2025)
    grant(@editor, season_2025, %w[view confirm_champions])
    db = ActiveRecord::Base.connection
    unreconciled_id = db.select_value(<<~SQL)
      INSERT INTO tournament_champions (tournament_id, year, slug, champion_label, source, mvp_name, created_at, updated_at)
      VALUES (#{season_2025.id}, 2025, '2025-maroon', 'Class of 2002/04', 'GuamPDN / WhatsApp confirmation',
        'Synthetic Unreconciled MVP', now(), now()) RETURNING id
    SQL
    unreconciled = TournamentChampion.find(unreconciled_id)
    assert Audit::ChampionProvenance.unconfirmed_bundled?(unreconciled)

    # Ordinary notes PATCH leaves it unconfirmed.
    patch "#{path(season_2025)}/#{unreconciled.id}", params: { champion: { notes: "Routine note" } },
      headers: headers(@editor), as: :json
    assert_response :ok
    assert Audit::ChampionProvenance.unconfirmed_bundled?(unreconciled)

    # Explicit opt-in confirms with trusted user audit attribution and survives reconciliation.
    patch "#{path(season_2025)}/#{unreconciled.id}", params: { champion: { confirmTournamentAssociation: true } },
      headers: headers(@editor), as: :json
    assert_response :ok
    refute Audit::ChampionProvenance.unconfirmed_bundled?(unreconciled)
    event = AuditEvent.where(record_type: "TournamentChampion", record_id: unreconciled.id, action: "tournament_confirmed").sole
    assert_equal [ "user", @editor.id ], [ event.actor_type, event.actor_id ]
    assert_equal({ reconciled: 0 }, Audit::ChampionProvenance.reconcile!)
    refute unreconciled.reload.tournament_inferred_from_year?
  end

  test "confirmation parsing requires exact literal keys, rejects multiparameter, malformed, or conflicting aliases, and retains authorized true values" do
    champion = TournamentChampion.create!(
      tournament: @season, tournament_inferred_from_year: true,
      year: @season.year, champion_label: "Class of 2017", mvp_name: "Synthetic Strict Parsing MVP"
    )

    rejected_payloads = [
      { champion: { "confirmTournamentAssociation(1i)" => "true" } },
      { champion: { "confirm_tournament_association(1i)" => "true" } },
      { champion: { confirmTournamentAssociation: true, "confirmTournamentAssociation(1i)" => "true" } },
      { champion: { confirmTournamentAssociation: true, confirm_tournament_association: false } },
      { champion: { confirmTournamentAssociation: true, confirm_tournament_association: "false" } },
      { champion: { confirmTournamentAssociation: true, confirm_tournament_association: nil } },
      { champion: { confirmTournamentAssociation: [ "true" ] } },
      { champion: { confirmTournamentAssociation: { value: true } } },
      { champion: { confirmTournamentAssociation: true, confirm_tournament_association: [ "true" ] } },
      { champion: { confirmTournamentAssociation: true, confirm_tournament_association: { nested: true } } },
      { champion: { confirmTournamentAssociation: "TRUE" } },
      { "confirmTournamentAssociation(1i)" => "true" }
    ]

    rejected_payloads.each do |payload|
      patch "#{path}/#{champion.id}", params: payload, headers: headers(@editor), as: :json
      assert_response :ok
      assert champion.reload.tournament_inferred_from_year?, "Expected payload #{payload.inspect} to fail closed"
      assert_empty AuditEvent.where(record_type: "TournamentChampion", record_id: champion.id, action: "tournament_confirmed"),
        "Expected payload #{payload.inspect} not to record tournament_confirmed"
    end

    # Unauthorized reader still receives forbidden even with valid literal string "true".
    patch "#{path}/#{champion.id}", params: { champion: { confirmTournamentAssociation: "true" } },
      headers: headers(@reader), as: :json
    assert_response :forbidden
    assert champion.reload.tournament_inferred_from_year?

    # Positive authorized true / "true" across exact camelCase, snake_case, matching aliases, and unwrapped payload all confirm.
    [
      { champion: { confirmTournamentAssociation: "true" } },
      { champion: { confirm_tournament_association: "true" } },
      { champion: { confirmTournamentAssociation: true, confirm_tournament_association: "true" } },
      { confirmTournamentAssociation: "true" }
    ].each do |payload|
      champion.update_columns(tournament_inferred_from_year: true)
      patch "#{path}/#{champion.id}", params: payload, headers: headers(@editor), as: :json
      assert_response :ok
      refute champion.reload.tournament_inferred_from_year?, "Expected payload #{payload.inspect} to confirm"
      event = AuditEvent.where(record_type: "TournamentChampion", record_id: champion.id, action: "tournament_confirmed").order(:id).last!
      assert_equal [ "user", @editor.id ], [ event.actor_type, event.actor_id ]
      assert_equal({}, event.metadata_json)
      assert_equal %w[id tournament_id tournament_inferred_from_year year], event.before_json.keys.sort
      assert_equal %w[id tournament_id tournament_inferred_from_year year], event.after_json.keys.sort
      %w[actor_name actor_email actor_role reason request_id http_method route_path ip_address].each do |field|
        assert_nil event.public_send(field), "Expected #{field} to be minimized on explicit confirmation"
      end
    end
  end

  test "ordinary unlinked champion PATCH preserves request and actor audit metadata" do
    champion = TournamentChampion.create!(
      tournament: @season, tournament_inferred_from_year: false,
      year: @season.year, source: "admin_confirmed",
      champion_label: "Class of 2017", notes: "Initial note"
    )

    patch "#{path}/#{champion.id}",
      params: { champion: { notes: "Updated ordinary note" } },
      headers: headers(@editor).merge("X-Request-Id" => "req-ordinary-champ-1"),
      as: :json
    assert_response :ok

    event = AuditEvent.where(record_type: "TournamentChampion", record_id: champion.id, action: "update").order(:id).last!
    assert_equal({}, event.metadata_json)
    assert_equal "Updated ordinary note", event.after_json["notes"]
    assert_equal @editor.role, event.actor_role
    assert_equal "PATCH", event.http_method
    assert_equal "#{path}/#{champion.id}", event.route_path
    assert event.request_id.present?, "Expected ordinary unlinked champion update to retain request_id"
    assert event.ip_address.present?, "Expected ordinary unlinked champion update to retain ip_address"
  end

  test "duplicate champion confirmation returns the existing conflict response" do
    params = { champion: { bracket: "maroon", championLabel: "Class of 2017" } }
    post path, params: params, headers: headers(@editor), as: :json
    assert_response :created
    assert_no_difference("TournamentChampion.count") do
      post path, params: params, headers: headers(@editor), as: :json
      assert_response :unprocessable_entity
    end
    assert_equal [ "Slug has already been taken" ], response.parsed_body.fetch("errors")
  end

  test "view alone cannot confirm and record mutations enforce the tournament path" do
    foreign = TournamentChampion.create!(tournament: @other, year: @other.year, champion_label: @second_class.display_name)
    get path, headers: headers(@reader)
    assert_response :ok
    assert_empty response.parsed_body.fetch("champions")

    get path, headers: headers(@confirmer)
    assert_response :ok
    get path(@other), headers: headers(@editor)
    assert_response :forbidden

    post path, params: { championLabel: "Class of 2017" }, headers: headers(@reader), as: :json
    assert_response :forbidden
    post path, params: { championLabel: "Class of 2017", bracket: "typo" }, headers: headers(@confirmer), as: :json
    assert_response :unprocessable_entity
    post path, params: { championLabel: "Class of 2017", primary: nil, position: nil }, headers: headers(@confirmer), as: :json
    assert_response :unprocessable_entity
    post path, params: { championLabel: "Class of 2017" }, headers: headers(@confirmer), as: :json
    assert_response :created

    [ @editor, @admin ].each do |actor|
      patch "#{path}/#{foreign.id}", params: { score: "Other score" }, headers: headers(actor), as: :json
      assert_response :not_found
      delete "#{path}/#{foreign.id}", headers: headers(actor)
      assert_response :not_found
    end
    assert_nil foreign.reload.score
  end

  test "team suggestions belong to the selected season, and history privileges do not publish Site Mode" do
    @season.teams.create!(display_name: "Class of 2017", class_year_label: "2017")
    @other.teams.create!(display_name: "Class of 2018", class_year_label: "2018")
    get "#{path}/team-options", headers: headers(@editor)
    assert_response :ok
    assert_equal [ "Class of 2017" ], response.parsed_body.fetch("teams")
    get "#{path}/team-options", headers: headers(@reader)
    assert_response :forbidden

    [ [ "tournament_recap", @season ], [ "tournament_recap", @other ], [ "fundraising", @season ] ].each do |mode, season|
      assert_no_difference "SitePublication.count" do
        post "/api/v1/admin/site-mode/publish", params: { mode: mode, tournamentId: season.id }, headers: headers(@editor), as: :json
        assert_response :forbidden
      end
    end

    TournamentChampion.create!(tournament: @other, year: @other.year, champion_label: "Class of 2018")
    post "/api/v1/admin/site-mode/publish", params: { mode: "tournament_recap", tournamentId: @season.id }, headers: headers(@admin), as: :json
    assert_response :created
    assert_empty SiteMode::Resolver.new.champion_records
  end

  private

  def tournament(name, year)
    Tournament.create!(name: name, year: year, start_date: Date.new(year, 7, 1), end_date: Date.new(year, 7, 16))
  end

  def cohort(year)
    ClassCohort.find_or_create_by!(graduation_year: year) do |record|
      record.key = year.to_s.last(2)
      record.display_name = "Class of #{year}"
      record.short_label = "'#{record.key}"
    end
  end

  def grant(user, season, actions)
    PermissionGrant.create!(user: user, email: user.email, scope_type: "tournament", scope_id: season.id,
      capability: "history_and_media", actions: actions, granted_by: @admin, accepted_at: Time.current)
  end

  def path(season = @season)
    "/api/v1/admin/tournaments/#{season.id}/champions"
  end

  def headers(user)
    { "Authorization" => "Bearer test_token_#{user.id}" }
  end
end
