class StageHafapassMappingIdentitiesAndHighlights < ActiveRecord::Migration[8.1]
  def up
    create_table :tournament_hafapass_bindings do |t|
      t.references :tournament, null: false, foreign_key: { on_delete: :restrict }, index: { unique: true }
      t.string :external_event_id, null: false
      t.boolean :sync_enabled, null: false, default: false
      t.datetime :outage_masked_at
      t.datetime :archived_at

      t.text :snapshot_ciphertext
      t.string :snapshot_revision
      t.datetime :snapshot_fetched_at
      t.text :candidate_snapshot_ciphertext
      t.string :candidate_snapshot_revision
      t.datetime :candidate_snapshot_fetched_at

      t.datetime :refresh_lease_until
      t.string :refresh_lease_token
      t.datetime :last_attempt_at
      t.datetime :last_succeeded_at
      t.datetime :last_failure_at
      t.string :last_failure_code
      t.string :last_failure_message
      t.integer :consecutive_failure_count, null: false, default: 0

      t.timestamps

      t.index :external_event_id, unique: true
      t.check_constraint "btrim(external_event_id) <> ''", name: "chk_tournament_hafapass_bindings_external_event_id_not_blank"
      t.check_constraint "consecutive_failure_count >= 0", name: "chk_tournament_hafapass_bindings_failure_count_non_negative"
    end

    add_column :tournaments, :roster_publication_policy, :string, null: false, default: "private"
    add_check_constraint :tournaments,
      "roster_publication_policy IN ('private', 'legacy_public')",
      name: "chk_tournaments_roster_publication_policy"

    add_column :teams, :external_team_id, :string
    add_column :teams, :source_status, :string
    add_column :teams, :source_display_name, :string
    add_column :teams, :source_class_year_label, :string
    add_column :teams, :mapping_conflict, :boolean, null: false, default: false
    add_column :teams, :mapping_conflict_reason, :string
    add_column :teams, :source_revision, :string
    add_check_constraint :teams,
      "external_team_id IS NULL OR btrim(external_team_id) <> ''",
      name: "chk_teams_external_team_id_not_blank"
    add_check_constraint :teams,
      "source_status IS NULL OR source_status IN ('active', 'withdrawn')",
      name: "chk_teams_source_status"
    add_index :teams, :external_team_id,
      unique: true,
      where: "external_team_id IS NOT NULL",
      name: "index_teams_on_external_team_id"
    add_index :teams, [ :tournament_id, :display_name ],
      unique: true,
      where: "external_team_id IS NULL",
      name: "index_teams_on_tournament_and_display_name_unlinked"

    add_column :roster_entries, :external_player_id, :string
    add_column :roster_entries, :source_status, :string
    add_column :roster_entries, :source_revision, :string
    add_column :roster_entries, :clearance_status, :string
    add_column :roster_entries, :publication_hold, :boolean, null: false, default: true
    add_column :roster_entries, :erased_at, :datetime
    add_column :roster_entries, :mapping_conflict, :boolean, null: false, default: false
    add_column :roster_entries, :mapping_conflict_reason, :string
    add_column :roster_entries, :publication_status, :string, null: false, default: "private"
    add_column :roster_entries, :published_at, :datetime
    add_reference :roster_entries, :published_by, foreign_key: { to_table: :users, on_delete: :nullify }
    add_check_constraint :roster_entries,
      "external_player_id IS NULL OR btrim(external_player_id) <> ''",
      name: "chk_roster_entries_external_player_id_not_blank"
    add_check_constraint :roster_entries,
      "source_status IS NULL OR source_status IN ('active', 'withdrawn', 'removed')",
      name: "chk_roster_entries_source_status"
    add_check_constraint :roster_entries,
      "clearance_status IS NULL OR clearance_status IN ('cleared', 'pending', 'ineligible', 'withdrawn')",
      name: "chk_roster_entries_clearance_status"
    add_check_constraint :roster_entries,
      "publication_status IN ('private', 'published', 'unpublished')",
      name: "chk_roster_entries_publication_status"
    add_index :roster_entries, :external_player_id,
      unique: true,
      where: "external_player_id IS NOT NULL",
      name: "index_roster_entries_on_external_player_id"
    add_index :roster_entries, "team_id, lower(btrim((name)::text))",
      unique: true,
      where: "external_player_id IS NULL",
      name: "index_roster_entries_on_team_and_lower_name_unlinked"

    add_column :games, :top_performer_entries_json, :jsonb, null: false, default: []
    add_check_constraint :games,
      "jsonb_typeof(top_performer_entries_json) = 'array'",
      name: "chk_games_top_performer_entries_json_array"

    add_column :tournament_champions, :mvp_entries_json, :jsonb, null: false, default: []
    add_check_constraint :tournament_champions,
      "jsonb_typeof(mvp_entries_json) = 'array'",
      name: "chk_tournament_champions_mvp_entries_json_array"
  end

  def down
    remove_check_constraint :tournament_champions, name: "chk_tournament_champions_mvp_entries_json_array"
    remove_column :tournament_champions, :mvp_entries_json

    remove_check_constraint :games, name: "chk_games_top_performer_entries_json_array"
    remove_column :games, :top_performer_entries_json

    remove_index :roster_entries, name: "index_roster_entries_on_team_and_lower_name_unlinked" if index_exists?(:roster_entries, name: "index_roster_entries_on_team_and_lower_name_unlinked")
    remove_index :roster_entries, name: "index_roster_entries_on_external_player_id" if index_exists?(:roster_entries, name: "index_roster_entries_on_external_player_id")
    remove_check_constraint :roster_entries, name: "chk_roster_entries_publication_status"
    remove_check_constraint :roster_entries, name: "chk_roster_entries_clearance_status"
    remove_check_constraint :roster_entries, name: "chk_roster_entries_source_status"
    remove_check_constraint :roster_entries, name: "chk_roster_entries_external_player_id_not_blank"
    remove_reference :roster_entries, :published_by, foreign_key: { to_table: :users }
    remove_columns :roster_entries,
      :external_player_id, :source_status, :source_revision, :clearance_status,
      :publication_hold, :erased_at, :mapping_conflict, :mapping_conflict_reason,
      :publication_status, :published_at

    remove_index :teams, name: "index_teams_on_tournament_and_display_name_unlinked" if index_exists?(:teams, name: "index_teams_on_tournament_and_display_name_unlinked")
    remove_index :teams, name: "index_teams_on_external_team_id" if index_exists?(:teams, name: "index_teams_on_external_team_id")
    remove_check_constraint :teams, name: "chk_teams_source_status"
    remove_check_constraint :teams, name: "chk_teams_external_team_id_not_blank"
    remove_columns :teams,
      :external_team_id, :source_status, :source_display_name, :source_class_year_label,
      :mapping_conflict, :mapping_conflict_reason, :source_revision

    remove_check_constraint :tournaments, name: "chk_tournaments_roster_publication_policy"
    remove_column :tournaments, :roster_publication_policy

    drop_table :tournament_hafapass_bindings

    Audit::DatabaseTriggers.install!(connection)
  end
end
