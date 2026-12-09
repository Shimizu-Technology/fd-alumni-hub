require "csv"
require "json"
require "test_helper"

class ScheduleDryRunTest < ActionDispatch::IntegrationTest
  SCHEDULE_PATH = Rails.root.join("..", "data", "schedules", "fd-2026-pool-play-2026-06-27.json").expand_path.freeze
  MAX_DRY_RUN_SECONDS = 600.0

  setup do
    @admin = User.create!(email: "dryrun-admin@example.org", role: "admin")
  end

  test "2026-sized 61-game schedule import preview, commit, publish, and public schedule query completes under 10 minutes" do
    payload = JSON.parse(SCHEDULE_PATH.read)
    source_games = payload.fetch("games")
    assert_equal 61, source_games.length, "Expected 61 games in the 2026 organizer schedule fixture"

    venue = payload.dig("source", "venue") || "The Jungle"
    tournament_attrs = payload.fetch("tournament")
    tournament = Tournament.create!(
      name: tournament_attrs.fetch("name"),
      year: tournament_attrs.fetch("year"),
      start_date: Date.iso8601(tournament_attrs.fetch("startDate")),
      end_date: Date.iso8601(tournament_attrs.fetch("endDate")),
      status: tournament_attrs.fetch("status")
    )
    tournament.ensure_default_divisions!

    csv_content = CSV.generate(headers: true) do |csv|
      csv << %w[game_number date time away_team home_team phase venue]
      source_games.each do |entry|
        csv << [
          entry.fetch("gameNumber"),
          entry.fetch("date"),
          entry.fetch("time"),
          entry.fetch("awayTeam"),
          entry.fetch("homeTeam"),
          entry.fetch("phase"),
          venue
        ]
      end
    end

    started_at = Process.clock_gettime(Process::CLOCK_MONOTONIC)

    # 1. Preview CSV via Imports::SchedulePreview (read-only)
    preview = Imports::SchedulePreview.call(
      tournament: tournament,
      content: csv_content,
      format: "csv",
      default_venue: venue
    )
    assert_equal "csv", preview[:detectedFormat]
    assert_equal 61, preview.dig(:summary, :totalRows)
    assert_equal 61, preview.dig(:summary, :createCount)
    assert_equal 0, preview.dig(:summary, :errorCount), "Preview errors: #{preview[:rows].select { |r| r[:errors].any? }.inspect}"
    assert_equal 32, preview.dig(:summary, :newTeamsCount)
    assert_equal 0, tournament.games.count, "Preview must remain strictly read-only"

    # 2. Commit via Imports::ScheduleCommit
    commit = Imports::ScheduleCommit.call(
      tournament: tournament,
      rows: preview[:rows],
      default_venue: venue,
      actor: @admin
    )
    assert_equal 61, commit[:createdGames]
    assert_equal 32, commit[:createdTeams]
    assert_equal 0, commit[:updatedGames]
    assert_equal 0, commit[:unchangedGames]

    # 3. Publish schedule via SiteMode
    post "/api/v1/admin/site-mode/publish",
      params: { mode: "schedule_ready", tournamentId: tournament.id, publishSchedule: true },
      headers: { "Authorization" => "Bearer test_token_#{@admin.id}" },
      as: :json
    assert_response :created
    assert tournament.reload.publicly_visible_schedule?

    # 4. Query public schedule API and verify all 61 games and 32 teams appear accurately
    get "/api/v1/public/schedule"
    assert_response :success
    body = response.parsed_body

    elapsed = Process.clock_gettime(Process::CLOCK_MONOTONIC) - started_at

    assert_equal tournament.id.to_s, body.dig("tournament", "id")
    public_games = body.fetch("games")
    public_teams = body.fetch("teams")
    assert_equal 61, public_games.length
    assert_equal 32, public_teams.length

    expected_numbers = source_games.map { |entry| entry.fetch("gameNumber") }.sort
    actual_numbers = public_games.map { |entry| entry.fetch("gameNumber") }.sort
    assert_equal expected_numbers, actual_numbers

    opener = public_games.find { |entry| entry["gameNumber"] == "1" }
    assert_not_nil opener
    assert_equal "79/80", opener.dig("awayTeam", "displayName")
    assert_equal "84/85", opener.dig("homeTeam", "displayName")
    assert_equal "pool", opener["phase"]
    assert_equal venue, opener["venue"]

    father_son = public_games.find { |entry| entry["gameNumber"] == "FS03" }
    assert_not_nil father_son
    assert_equal "FS1", father_son.dig("awayTeam", "displayName")
    assert_equal "FS3", father_son.dig("homeTeam", "displayName")
    assert_equal "fatherson", father_son["phase"]

    assert_operator elapsed, :<, MAX_DRY_RUN_SECONDS,
      "Expected 61-game import + publish dry run to complete under #{MAX_DRY_RUN_SECONDS}s, took #{elapsed.round(3)}s"
  end
end
