class StageHafapassRosterMapping < ActiveRecord::Migration[8.1]
  def up
    execute "SET LOCAL lock_timeout = '2s'"
    execute "SET LOCAL statement_timeout = '30s'"

    add_column :roster_entries, :expected_hafapass_player_id, :string
    add_column :roster_entries, :source_status, :string
    add_column :roster_entries, :clearance_status, :string
    add_column :roster_entries, :publication_hold, :boolean, null: false, default: true
    add_column :roster_entries, :erased_at, :datetime
    add_column :roster_entries, :mapping_conflict, :boolean, null: false, default: false
    add_column :roster_entries, :publication_status, :string, null: false, default: "private"
    add_column :roster_entries, :published_at, :datetime
    add_reference :roster_entries, :published_by, index: false
    add_foreign_key :roster_entries, :users, column: :published_by_id, on_delete: :nullify, validate: false

    add_check_constraint :roster_entries, "btrim(expected_hafapass_player_id) <> ''",
      name: "chk_roster_entries_expected_hafapass_player_id_not_blank", validate: false
    add_check_constraint :roster_entries, "source_status IN ('active', 'inactive')",
      name: "chk_roster_entries_source_status", validate: false
    add_check_constraint :roster_entries, "clearance_status IN ('cleared', 'pending', 'ineligible')",
      name: "chk_roster_entries_clearance_status", validate: false
    add_check_constraint :roster_entries, "publication_status IN ('private', 'published', 'unpublished')",
      name: "chk_roster_entries_publication_status", validate: false
  end

  def down
    Audit::DatabaseTriggers.require_pre_link!(connection)
    mapping_indexes = %w[index_roster_entries_on_expected_hafapass_player_id
      index_roster_entries_on_team_and_lower_name_unlinked index_roster_entries_on_published_by_id]
    if mapping_indexes.any? { |name| index_name_exists?(:roster_entries, name) }
      raise ActiveRecord::MigrationError, "Roll back the HafaPass mapping indexes before removing their columns"
    end

    remove_columns :roster_entries, :expected_hafapass_player_id, :source_status, :clearance_status,
      :publication_hold, :erased_at, :mapping_conflict, :publication_status, :published_at, :published_by_id
  end
end
