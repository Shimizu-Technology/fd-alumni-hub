class StageMappedChampionRecognitions < ActiveRecord::Migration[8.1]
  def up
    execute "SET LOCAL lock_timeout = '2s'"
    execute "SET LOCAL statement_timeout = '30s'"
    add_column :tournament_champions, :tournament_inferred_from_year, :boolean, null: false, default: false
    add_column :tournament_champions, :mvp_entries_json, :jsonb, null: false, default: []
    add_check_constraint :tournament_champions,
      "jsonb_typeof(mvp_entries_json) = 'array' AND ((tournament_id IS NOT NULL AND NOT tournament_inferred_from_year) OR mvp_entries_json = '[]'::jsonb)",
      name: "chk_tournament_champions_mvp_entries_json_mapped", validate: false
  end

  def down
    Audit::DatabaseTriggers.require_pre_link!(connection)
    remove_columns :tournament_champions, :mvp_entries_json, :tournament_inferred_from_year
  end
end
