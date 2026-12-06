require_relative "support/hafapass_mapping_indexes"

class IndexHafapassTeamMapping < ActiveRecord::Migration[8.1]
  include HafapassMappingIndexes
  disable_ddl_transaction!

  NAME_COLUMNS = %i[tournament_id display_name].freeze
  INDEXES = {
    "index_teams_on_hafapass_team_id" => [ %i[hafapass_team_id], "hafapass_team_id IS NOT NULL", true ],
    "index_teams_on_tournament_and_display_name_unlinked" => [ NAME_COLUMNS, "hafapass_team_id IS NULL", true ]
  }.freeze

  def up
    build_mapping_indexes(:teams, INDEXES)
  end

  def down
    revert_mapping_indexes(:teams, INDEXES, "index_teams_on_tournament_and_display_name", NAME_COLUMNS)
  end
end
