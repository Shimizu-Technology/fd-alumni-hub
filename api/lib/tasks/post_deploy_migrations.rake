namespace :db do
  namespace :migrate do
    desc "Apply post-deploy contract migrations after old application processes drain (requires CONFIRM_LEGACY_PROCESSES_DRAINED=1)"
    task post_deploy: :environment do
      unless ENV["CONFIRM_LEGACY_PROCESSES_DRAINED"] == "1"
        abort "Refusing to run post-deploy contract migrations without CONFIRM_LEGACY_PROCESSES_DRAINED=1 (verify all pre-p2.17 validators/processes have drained first)."
      end

      ActiveRecord::MigrationContext.new([ Rails.root.join("db/post_deploy_migrate") ]).migrate
    end

    namespace :status do
      desc "Show status of post-deploy contract migrations"
      task post_deploy: :environment do
        context = ActiveRecord::MigrationContext.new([ Rails.root.join("db/post_deploy_migrate") ])
        context.migrations_status.each do |status, version, name|
          puts format("%s  %s  %s", status, version, name)
        end
      end
    end
  end

  namespace :rollback do
    desc "Roll back the last post-deploy contract migration"
    task post_deploy: :environment do
      steps = ENV.fetch("STEP", "1").to_i
      ActiveRecord::MigrationContext.new([ Rails.root.join("db/post_deploy_migrate") ]).rollback(steps)
    end
  end
end
