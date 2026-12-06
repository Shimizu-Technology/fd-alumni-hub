require_relative "support/hafapass_mapping_indexes"

class IndexHafapassRosterMapping < ActiveRecord::Migration[8.1]
  include HafapassMappingIndexes
  disable_ddl_transaction!

  NAME_COLUMNS = "team_id, lower(btrim((name)::text))"
  INDEXES = {
    "index_roster_entries_on_expected_hafapass_player_id" =>
      [ %i[expected_hafapass_player_id], "expected_hafapass_player_id IS NOT NULL", true ],
    "index_roster_entries_on_team_and_lower_name_unlinked" =>
      [ NAME_COLUMNS, "expected_hafapass_player_id IS NULL", true ],
    "index_roster_entries_on_published_by_id" => [ %i[published_by_id], nil, false ]
  }.freeze

  def up
    build_mapping_indexes(:roster_entries, INDEXES)
  end

  def down
    revert_mapping_indexes(:roster_entries, INDEXES, "index_roster_entries_on_team_and_lower_name", NAME_COLUMNS)
  end
end
