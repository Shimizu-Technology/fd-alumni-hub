class ValidateHafapassMappingConstraints < ActiveRecord::Migration[8.1]
  disable_ddl_transaction!

  CHECKS = {
    tournaments: %w[chk_tournaments_roster_publication_policy chk_tournaments_roster_publication_policy_origin],
    teams: %w[chk_teams_hafapass_team_id_not_blank chk_teams_source_status],
    roster_entries: %w[chk_roster_entries_expected_hafapass_player_id_not_blank chk_roster_entries_source_status
      chk_roster_entries_clearance_status chk_roster_entries_publication_status],
    games: %w[chk_games_top_performer_entries_json_array],
    tournament_champions: %w[chk_tournament_champions_mvp_entries_json_mapped]
  }.freeze

  def up
    CHECKS.each do |table, names|
      with_bounded_validation do
        names.each { |name| validate_check_constraint table, name: name }
      end
    end
    with_bounded_validation { validate_foreign_key :roster_entries, :users, column: :published_by_id }
  end

  # Validated constraints still enforce the same writes after this version is rolled back.
  def down
  end

  private

  def with_bounded_validation
    connection.transaction do
      execute "SET LOCAL lock_timeout = '2s'"
      execute "SET LOCAL statement_timeout = '2min'"
      yield
    end
  end
end
