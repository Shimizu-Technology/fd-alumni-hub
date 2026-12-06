class StageHafapassTeamMapping < ActiveRecord::Migration[8.1]
  def up
    execute "SET LOCAL lock_timeout = '2s'"
    execute "SET LOCAL statement_timeout = '30s'"

    add_column :teams, :hafapass_team_id, :string
    add_column :teams, :source_status, :string
    add_column :teams, :source_display_name, :string
    add_column :teams, :source_class_year_label, :string
    add_column :teams, :mapping_conflict, :boolean, null: false, default: false

    add_check_constraint :teams, "btrim(hafapass_team_id) <> ''",
      name: "chk_teams_hafapass_team_id_not_blank", validate: false
    add_check_constraint :teams, "source_status IN ('active', 'withdrawn')",
      name: "chk_teams_source_status", validate: false
  end

  def down
    Audit::DatabaseTriggers.require_pre_link!(connection)
    mapping_indexes = %w[index_teams_on_hafapass_team_id
      index_teams_on_tournament_and_display_name_unlinked]
    if mapping_indexes.any? { |name| index_name_exists?(:teams, name) }
      raise ActiveRecord::MigrationError, "Roll back the HafaPass mapping indexes before removing their columns"
    end

    remove_columns :teams, :hafapass_team_id, :source_status, :source_display_name,
      :source_class_year_label, :mapping_conflict
  end
end
