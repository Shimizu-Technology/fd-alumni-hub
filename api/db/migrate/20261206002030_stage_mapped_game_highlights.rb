class StageMappedGameHighlights < ActiveRecord::Migration[8.1]
  def up
    execute "SET LOCAL lock_timeout = '2s'"
    execute "SET LOCAL statement_timeout = '30s'"
    add_column :games, :top_performer_entries_json, :jsonb, null: false, default: []
    add_check_constraint :games, "jsonb_typeof(top_performer_entries_json) = 'array'",
      name: "chk_games_top_performer_entries_json_array", validate: false
  end

  def down
    Audit::DatabaseTriggers.require_pre_link!(connection)
    remove_column :games, :top_performer_entries_json
  end
end
