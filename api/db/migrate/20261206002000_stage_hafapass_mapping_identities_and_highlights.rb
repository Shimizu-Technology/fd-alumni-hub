class StageHafapassMappingIdentitiesAndHighlights < ActiveRecord::Migration[8.1]
  def up
    execute "SET LOCAL lock_timeout = '2s'"
    execute "SET LOCAL statement_timeout = '30s'"

    create_table :audit_capture_v9_floor, id: false do |t|
      t.integer :version, null: false, primary_key: true
      t.check_constraint "version = 9", name: "chk_audit_capture_v9_floor_version"
    end

    create_table :audit_privacy_scopes, primary_key: %i[scope_kind scope_id] do |t|
      t.string :scope_kind, null: false
      t.bigint :scope_id, null: false
    end

    create_table :hafapass_tournament_bindings do |t|
      t.references :tournament, null: false, foreign_key: { on_delete: :restrict }, index: { unique: true }
      t.string :external_event_id, limit: 64, null: false
      t.boolean :sync_enabled, null: false, default: false
      t.timestamptz :outage_masked_at
      t.datetime :archived_at
      t.timestamps

      t.index :external_event_id, unique: true
      t.check_constraint "btrim(external_event_id) <> ''", name: "chk_hafapass_tournament_bindings_event_id_not_blank"
    end

    add_column :tournaments, :roster_publication_policy, :string, null: false, default: "private"
    add_column :tournaments, :roster_publication_policy_origin, :string, null: false, default: "default"
    add_check_constraint :tournaments, "roster_publication_policy IN ('private', 'legacy_public')",
      name: "chk_tournaments_roster_publication_policy", validate: false
    add_check_constraint :tournaments, "roster_publication_policy_origin IN ('default', 'backfill', 'explicit')",
      name: "chk_tournaments_roster_publication_policy_origin", validate: false

    Audit::DatabaseTriggers.install!(connection, version: 9)
  end

  def down
    Audit::DatabaseTriggers.require_pre_link!(connection, dropping_policy: true)
    execute "DROP TRIGGER fd_audit_publication_policy_origin ON tournaments"
    remove_columns :tournaments, :roster_publication_policy, :roster_publication_policy_origin
    drop_table :hafapass_tournament_bindings
    drop_table :audit_privacy_scopes
    drop_table :audit_capture_v9_floor
    Audit::DatabaseTriggers.install!(connection, version: 8)
    Audit::DatabaseTriggers.remove_v9_helpers!(connection)
  end
end
