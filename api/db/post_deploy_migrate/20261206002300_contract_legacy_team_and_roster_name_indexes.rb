class ContractLegacyTeamAndRosterNameIndexes < ActiveRecord::Migration[8.1]
  REQUIRED_REPLACEMENT_INDEXES = %w[
    index_teams_on_tournament_and_display_name_unlinked
    index_teams_on_external_team_id
    index_roster_entries_on_team_and_lower_name_unlinked
    index_roster_entries_on_external_player_id
  ].freeze

  def up
    verify_replacement_indexes_valid!

    if index_exists?(:teams, name: "index_teams_on_tournament_and_display_name")
      remove_index :teams, name: "index_teams_on_tournament_and_display_name"
    end

    if index_exists?(:roster_entries, name: "index_roster_entries_on_team_and_lower_name")
      remove_index :roster_entries, name: "index_roster_entries_on_team_and_lower_name"
    end
  end

  def down
    unless index_exists?(:teams, name: "index_teams_on_tournament_and_display_name")
      add_index :teams, [ :tournament_id, :display_name ],
        unique: true,
        name: "index_teams_on_tournament_and_display_name"
    end

    unless index_exists?(:roster_entries, name: "index_roster_entries_on_team_and_lower_name")
      add_index :roster_entries, "team_id, lower(btrim((name)::text))",
        unique: true,
        name: "index_roster_entries_on_team_and_lower_name"
    end
  end

  private

  def verify_replacement_indexes_valid!
    rows = select_all(<<~SQL).to_a
      SELECT c.relname AS index_name, i.indisvalid, i.indisready
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = current_schema()
        AND c.relname IN (#{REQUIRED_REPLACEMENT_INDEXES.map { |name| connection.quote(name) }.join(", ")})
    SQL
    by_name = rows.index_by { |row| row["index_name"] }

    invalid = REQUIRED_REPLACEMENT_INDEXES.reject do |name|
      row = by_name[name]
      row && row["indisvalid"] && row["indisready"]
    end

    return if invalid.empty?

    raise ActiveRecord::MigrationError,
      "Refusing to contract legacy full unique indexes; required replacement indexes are missing or invalid: #{invalid.join(", ")}"
  end
end
