%w[db:schema:load db:prepare db:migrate].each do |task|
  Rake::Task[task].enhance { Audit::DatabaseTriggers.install! }
end

if Rake::Task.task_defined?("db:test:prepare")
  Rake::Task["db:test:prepare"].enhance do
    ActiveRecord::Tasks::DatabaseTasks.with_temporary_pool_for_each(env: "test") do |pool|
      pool.with_connection { |conn| Audit::DatabaseTriggers.install!(conn) }
    end
  end
end

namespace :audit do
  desc "Backfill the audit history from the existing finance ledger"
  task backfill_finance: :environment do
    Audit::LegacyFinanceSync.backfill!
  end
end

namespace :audit do
  desc "Checkpoint all committed audit events"
  task checkpoint: :environment do
    puts JSON.pretty_generate(Audit::CheckpointService.create!&.api_json)
  end

  desc "Verify the audit checkpoint chain"
  task verify_checkpoints: :environment do
    result = Audit::CheckpointService.verify!
    puts JSON.pretty_generate(result)
    abort "Audit checkpoint verification failed" unless result[:valid]
  end

  desc "Reconcile bundled year-only champion provenance after draining pre-p2.17 importers"
  task reconcile_champion_provenance: :environment do
    puts JSON.pretty_generate(Audit::ChampionProvenance.reconcile!)
  end
end

Rake::Task["db:schema:load"].enhance([ "audit:require_unexpanded_schema_load" ])

namespace :audit do
  task require_unexpanded_schema_load: "db:load_config" do
    ActiveRecord::Tasks::DatabaseTasks.with_temporary_pool_for_each do |pool|
      pool.with_connection do |connection|
        if connection.table_exists?(:audit_capture_v9_floor)
          abort "Refusing db:schema:load into an expanded database. Load into a new, empty database."
        end
      end
    rescue ActiveRecord::NoDatabaseError
      # Rails handles databases that have yet to be created.
    end
  end
end
