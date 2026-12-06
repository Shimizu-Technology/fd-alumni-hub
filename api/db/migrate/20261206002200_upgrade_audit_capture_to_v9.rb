class UpgradeAuditCaptureToV9 < ActiveRecord::Migration[8.1]
  def up
    Audit::DatabaseTriggers.install!(connection)
  end

  def down
    Audit::DatabaseTriggers.install!(connection, version: 8)
  end
end
