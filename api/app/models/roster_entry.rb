class RosterEntry < ApplicationRecord
  SOURCE_STATUSES = %w[active withdrawn removed].freeze
  CLEARANCE_STATUSES = %w[cleared pending ineligible withdrawn].freeze
  PUBLICATION_STATUSES = %w[private published unpublished].freeze

  belongs_to :team
  belongs_to :published_by, class_name: "User", optional: true
  has_many :player_game_stats

  before_validation :normalize_fields

  validates :name, presence: true
  validates :external_player_id, uniqueness: true, allow_nil: true
  validates :source_status, inclusion: { in: SOURCE_STATUSES }, allow_nil: true
  validates :clearance_status, inclusion: { in: CLEARANCE_STATUSES }, allow_nil: true
  validates :publication_status, inclusion: { in: PUBLICATION_STATUSES }
  validates :publication_hold, inclusion: { in: [ true, false ] }
  validates :mapping_conflict, inclusion: { in: [ true, false ] }
  validate :unlinked_name_unique_within_team, if: -> { external_player_id.nil? && team_id.present? && name.present? }

  scope :active, -> { where(active: true) }
  scope :ordered, -> { order(:sort_order, :jersey_number, :name, :id) }

  def api_json
    {
      id: id.to_s,
      teamId: team_id.to_s,
      name: name,
      jerseyNumber: jersey_number,
      position: position,
      nickname: nickname,
      sortOrder: sort_order,
      active: active,
      createdAt: created_at&.iso8601,
      updatedAt: updated_at&.iso8601
    }
  end

  private

  def normalize_fields
    self.name = name.to_s.strip
    self.jersey_number = jersey_number.to_s.strip.presence
    self.position = position.to_s.strip.presence
    self.nickname = nickname.to_s.strip.presence
    self.external_player_id = external_player_id.to_s.strip.presence
    self.source_status = source_status.to_s.strip.downcase.presence
    self.source_revision = source_revision.to_s.strip.presence
    self.clearance_status = clearance_status.to_s.strip.downcase.presence
    self.mapping_conflict_reason = mapping_conflict_reason.to_s.strip.presence
  end

  def unlinked_name_unique_within_team
    normalized = name.to_s.strip.downcase
    return if normalized.blank?

    peers = RosterEntry.where(team_id: team_id, external_player_id: nil)
      .where("lower(btrim(name)) = ?", normalized)
    peers = peers.where.not(id: id) if persisted?
    errors.add(:name, "has already been taken") if peers.exists?
  end
end
