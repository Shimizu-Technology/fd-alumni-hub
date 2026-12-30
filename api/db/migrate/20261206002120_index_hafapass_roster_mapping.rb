require_relative "support/hafapass_mapping_indexes"

class IndexHafapassRosterMapping < ActiveRecord::Migration[8.1]
  include HafapassMappingIndexes
  disable_ddl_transaction!

  NAME_COLUMNS = HafapassMappingIndexes::ROSTER_NAME_COLUMNS
  INDEXES = HafapassMappingIndexes::SPECS.fetch(:roster_entries).fetch(:indexes)

  def up
    build_mapping_indexes(:roster_entries)
  end

  def down
    revert_mapping_indexes(:roster_entries)
  end
end
