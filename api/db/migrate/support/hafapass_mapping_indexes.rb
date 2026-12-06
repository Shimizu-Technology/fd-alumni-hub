module HafapassMappingIndexes
  def build_mapping_indexes(table, definitions)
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

  def revert_mapping_indexes(table, definitions, legacy_name, legacy_columns)
    connection.transaction do
      Audit::DatabaseTriggers.require_pre_link!(connection)
      verify_mapping_index!(mapping_index(table, legacy_name), legacy_name, legacy_columns, nil, true, healthy: true)
      definitions.reverse_each { |name, _| remove_index table, name: name }
    end
  end

  private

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
