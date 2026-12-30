module HafapassMappingIndexes
  TEAM_NAME_COLUMNS = %i[tournament_id display_name].freeze
  ROSTER_NAME_COLUMNS = "team_id, lower(btrim((name)::text))".freeze

  SPECS = {
    teams: {
      index_version: "20261206002110",
      legacy_name: "index_teams_on_tournament_and_display_name",
      legacy_columns: TEAM_NAME_COLUMNS,
      indexes: {
        "index_teams_on_hafapass_team_id" => [ %i[hafapass_team_id], "hafapass_team_id IS NOT NULL", true ],
        "index_teams_on_tournament_and_display_name_unlinked" => [ TEAM_NAME_COLUMNS, "hafapass_team_id IS NULL", true ]
      }.freeze
    }.freeze,
    roster_entries: {
      index_version: "20261206002120",
      legacy_name: "index_roster_entries_on_team_and_lower_name",
      legacy_columns: ROSTER_NAME_COLUMNS,
      indexes: {
        "index_roster_entries_on_expected_hafapass_player_id" =>
          [ %i[expected_hafapass_player_id], "expected_hafapass_player_id IS NOT NULL", true ],
        "index_roster_entries_on_team_and_lower_name_unlinked" =>
          [ ROSTER_NAME_COLUMNS, "expected_hafapass_player_id IS NULL", true ],
        "index_roster_entries_on_published_by_id" => [ %i[published_by_id], nil, false ]
      }.freeze
    }.freeze
  }.freeze

  def build_mapping_indexes(table, definitions = SPECS.fetch(table.to_sym).fetch(:indexes))
    timeouts = %w[lock_timeout statement_timeout].to_h { |setting| [ setting, select_value("SHOW #{setting}") ] }
    execute "SET lock_timeout = '2s'"
    execute "SET statement_timeout = '5min'"

    definitions.each do |name, (columns, predicate, unique)|
      info = mapping_index(table, name)
      if info
        verify_mapping_index!(info, name, columns, predicate, unique)
        next if info["healthy"]

        # A cancelled concurrent build leaves a catalog entry that must be removed before retrying.
        remove_index table, name: name, algorithm: :concurrently
      end

      add_index table, columns, name: name, where: predicate, unique: unique, algorithm: :concurrently
    end
  ensure
    timeouts&.each { |setting, value| execute "SET #{setting} = #{connection.quote(value)}" }
  end

  def revert_mapping_indexes(table, definitions = nil, legacy_name = nil, legacy_columns = nil)
    spec = SPECS.fetch(table.to_sym)
    definitions ||= spec.fetch(:indexes)
    legacy_name ||= spec.fetch(:legacy_name)
    legacy_columns ||= spec.fetch(:legacy_columns)

    connection.transaction do
      Audit::DatabaseTriggers.require_pre_link!(connection)
      verify_mapping_index!(mapping_index(table, legacy_name), legacy_name, legacy_columns, nil, true, healthy: true)
      definitions.reverse_each do |name, (columns, predicate, unique)|
        info = mapping_index(table, name)
        next unless info

        verify_mapping_index!(info, name, columns, predicate, unique)
        remove_index table, name: name
      end
    end
  end

  def cleanup_partial_mapping_indexes!(table)
    spec = SPECS.fetch(table.to_sym)
    if mapping_index_migration_recorded?(spec.fetch(:index_version))
      raise ActiveRecord::MigrationError, "Roll back the HafaPass mapping indexes before removing their columns"
    end

    present = spec.fetch(:indexes).keys.any? { |name| mapping_index(table, name).present? }
    return unless present

    revert_mapping_indexes(table)
  end

  private

  def mapping_index_migration_recorded?(version)
    table_name = connection.quote_table_name(connection.pool.schema_migration.table_name)
    connection.select_value("SELECT 1 FROM #{table_name} WHERE version = #{connection.quote(version.to_s)}").present?
  end

  def mapping_index(table, name)
    select_one(<<~SQL)
      SELECT i.indisvalid AND i.indisready AND i.indislive AND i.indimmediate AS healthy,
             pg_get_indexdef(i.indexrelid) AS definition,
             format('%I.%I', ns.nspname, source.relname) AS qualified_table
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
      JOIN pg_class source ON source.oid = i.indrelid
      JOIN pg_namespace ns ON ns.oid = source.relnamespace
      WHERE i.indrelid = #{connection.quote(table)}::regclass AND c.relname = #{connection.quote(name)}
    SQL
  end

  def verify_mapping_index!(info, name, columns, predicate, unique, healthy: false)
    keys = columns.is_a?(Array) ? columns.map(&:to_s) : columns.split(", ", 2)
    if info
      expected = "CREATE #{'UNIQUE ' if unique}INDEX #{name} ON #{info['qualified_table']} USING btree (#{keys.join(', ')})"
      expected += " WHERE (#{predicate})" if predicate
      return if info["definition"] == expected && (!healthy || info["healthy"])
    end

    raise ActiveRecord::MigrationError, "Wrong definition or validity for index #{name}"
  end
end
