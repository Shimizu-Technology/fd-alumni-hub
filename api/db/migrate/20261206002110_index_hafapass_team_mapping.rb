require_relative "support/hafapass_mapping_indexes"

class IndexHafapassTeamMapping < ActiveRecord::Migration[8.1]
  include HafapassMappingIndexes
  disable_ddl_transaction!

  NAME_COLUMNS = HafapassMappingIndexes::TEAM_NAME_COLUMNS
  INDEXES = HafapassMappingIndexes::SPECS.fetch(:teams).fetch(:indexes)

  def up
    build_mapping_indexes(:teams)
  end

  def down
    revert_mapping_indexes(:teams)
  end
end
