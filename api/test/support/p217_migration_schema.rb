module P217MigrationSchema
  PRE_LINK_BASE = 20261124000002
  EXPANDED = 20261206002200

  private

  # A committed schema lets normal migrations run concurrent DDL and lets independent
  # sessions see their fixtures without leaving committed audit rows in the test schema.
  def with_migrated_schema(version = EXPANDED)
    db = ActiveRecord::Base.connection
    original = db.schema_search_path
    schema = db.quote_table_name("p217_test_#{SecureRandom.hex(8)}")
    db.execute("CREATE SCHEMA #{schema}")
    db.schema_search_path = schema
    db.schema_cache.clear!
    context = db.pool.migration_context
    ActiveRecord::Migration.suppress_messages { context.migrate(version) }
    db.schema_cache.clear!
    ActiveRecord::Base.descendants.each(&:reset_column_information)
    yield db, context
  ensure
    if original
      db.schema_search_path = original
      db.schema_cache.clear!
      ActiveRecord::Base.descendants.each(&:reset_column_information)
      db.execute("DROP SCHEMA IF EXISTS #{schema} CASCADE")
    end
  end

  def with_pg_session(db)
    config = db.raw_connection.conninfo_hash.slice(:host, :port, :dbname, :user, :password, :sslmode)
    session = PG.connect(config)
    session.exec("SET search_path = #{db.schema_search_path}")
    session.exec("SET statement_timeout = '5s'")
    yield session
  ensure
    session&.close
  end
end
