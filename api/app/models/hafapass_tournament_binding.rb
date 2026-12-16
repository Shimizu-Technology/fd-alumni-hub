class HafapassTournamentBinding < ApplicationRecord
  belongs_to :tournament

  before_validation { self.external_event_id = external_event_id.to_s.strip.presence }

  validates :tournament_id, uniqueness: true
  validates :external_event_id, presence: true, uniqueness: true, length: { maximum: 64 }
  validates :sync_enabled, inclusion: { in: [ true, false ] }
end
