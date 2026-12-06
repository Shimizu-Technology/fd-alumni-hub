class TournamentHafapassBinding < ApplicationRecord
  belongs_to :tournament

  before_validation :normalize_fields

  validates :tournament_id, uniqueness: true
  validates :external_event_id, presence: true, uniqueness: true
  validates :sync_enabled, inclusion: { in: [ true, false ] }
  validates :consecutive_failure_count, numericality: { only_integer: true, greater_than_or_equal_to: 0 }

  private

  def normalize_fields
    self.external_event_id = external_event_id.to_s.strip.presence
    self.snapshot_revision = snapshot_revision.to_s.strip.presence
    self.candidate_snapshot_revision = candidate_snapshot_revision.to_s.strip.presence
    self.last_failure_code = last_failure_code.to_s.strip.presence
    self.last_failure_message = last_failure_message.to_s.strip.presence
  end
end
