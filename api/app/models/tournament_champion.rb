class TournamentChampion < ApplicationRecord
  include SafeUrlValidation

  STATUSES = %w[completed cancelled research_pending upcoming unknown].freeze
  BRACKETS = %w[overall maroon gold platinum unknown].freeze

  belongs_to :tournament, optional: true
  belongs_to :recap_article, class_name: "ArticleLink", optional: true
  belongs_to :highlight_video, class_name: "MediaAsset", optional: true
  has_many :tournament_champion_credits, dependent: :destroy
  has_many :class_cohorts, through: :tournament_champion_credits

  before_validation :normalize_keys
  after_commit :sync_champion_credits, if: :champion_credit_source_changed?

  validates :year, :slug, :status, presence: true
  validates :year, numericality: { only_integer: true }
  validates :slug, uniqueness: true
  validates :status, inclusion: { in: STATUSES }
  validates :primary, inclusion: { in: [ true, false ] }
  validates :position, numericality: { only_integer: true }
  validates :source, exclusion: { in: [ nil ] }
  validates :bracket, inclusion: { in: BRACKETS }
  validates :champion_label, presence: true, unless: :cancelled?
  validates_https_url :source_url, strict: true
  validate :mvp_entries_json_shape

  scope :for_tournament, ->(tournament) {
    where(tournament_id: tournament.id).or(where(tournament_id: nil, year: tournament.year))
  }
  scope :ordered, -> { order(year: :desc, position: :asc, id: :asc) }
  scope :completed, -> { where(status: "completed") }
  scope :primary_titles, -> { where(primary: true) }
  scope :with_champion_key, -> { where.not(champion_key: [ nil, "" ]) }

  def tournament=(value)
    self.tournament_inferred_from_year = false if value&.id != tournament_id
    super
  end

  def tournament_id=(value)
    normalized = value.present? ? value.to_i : nil
    self.tournament_inferred_from_year = false if normalized != tournament_id
    super
  end

  def confirm_tournament_association
    self.tournament_inferred_from_year = false if tournament_id.present?
  end

  def self.for_team(team)
    class_ids = class_cohort_ids_for_team(team)
    if class_ids.any?
      return completed.joins(:tournament_champion_credits)
        .where(tournament_champion_credits: { class_cohort_id: class_ids })
        .includes(tournament_champion_credits: :class_cohort)
        .distinct
        .ordered
    end

    keys = [ canonical_key(team.display_name), canonical_key(team.class_year_label) ].reject(&:blank?).uniq
    return none if keys.empty?

    completed.with_champion_key.where(champion_key: keys).includes(tournament_champion_credits: :class_cohort).ordered
  end

  def self.class_cohort_ids_for_team(team)
    if team.association(:team_class_memberships).loaded?
      team.team_class_memberships.map(&:class_cohort_id).compact
    elsif team.association(:class_cohorts).loaded?
      team.class_cohorts.map(&:id).compact
    else
      team.class_cohort_ids
    end
  end
  private_class_method :class_cohort_ids_for_team

  def self.title_counts
    credit_counts(primary_only: true)
  end

  def self.entry_title_counts
    completed.primary_titles.with_champion_key.includes(tournament_champion_credits: :class_cohort).ordered.group_by(&:champion_key).map do |champion_key, records|
      sorted_records = records.sort_by { |record| [ -record.year, record.position ] }
      {
        championKey: champion_key,
        championLabel: sorted_records.first.champion_label,
        titles: records.length,
        years: records.map(&:year).uniq.sort.reverse,
        records: sorted_records.map(&:api_json)
      }
    end.sort_by { |entry| [ -entry[:titles], entry[:championLabel] ] }
  end

  def self.credit_counts(primary_only: true)
    scope = TournamentChampionCredit.includes(:class_cohort, tournament_champion: { tournament_champion_credits: :class_cohort })
      .joins(:tournament_champion)
      .merge(completed.with_champion_key)
    scope = scope.merge(primary_titles) if primary_only

    scope.to_a.group_by(&:class_cohort).map do |cohort, credits|
      records = credits.map(&:tournament_champion).uniq
      sorted_records = records.sort_by { |record| [ -record.year, record.position ] }
      {
        championKey: cohort.key,
        championLabel: cohort.display_name,
        titles: records.length,
        years: records.map(&:year).uniq.sort.reverse,
        records: sorted_records.map(&:api_json)
      }
    end.sort_by { |entry| [ -entry[:titles], entry[:championLabel] ] }
  end

  def self.canonical_key_from_route(value)
    canonical_key(value.to_s.tr("-", "/"))
  end

  def self.route_key(value)
    canonical_key(value).tr("/", "-")
  end

  def self.canonical_key(value)
    text = value.to_s.downcase.gsub(/class\s+of/, "").gsub(/class/, "").tr("’'", "").strip
    segments = text.scan(/ad\d+|\d{2,4}/)
    if segments.any?
      return segments.map do |segment|
        segment.start_with?("ad") ? segment : segment.length == 4 ? segment[-2, 2] : segment.rjust(2, "0")
      end.join("/")
    end

    text.gsub(/[^a-z0-9]+/, "")
  end

  def api_json
    {
      id: id.to_s,
      tournamentId: tournament_id&.to_s,
      year: year,
      editionLabel: edition_label.presence,
      label: label,
      championLabel: champion_label.presence,
      championKey: champion_key.presence,
      championComponents: champion_components,
      creditedClasses: credited_classes_json,
      runnerUpLabel: runner_up_label.presence,
      runnerUpKey: runner_up_key.presence,
      score: score.presence,
      bracket: bracket,
      primary: primary,
      status: status,
      source: source,
      sourceUrl: source_url,
      mvpName: mvp_name,
      mvpNote: mvp_note,
      recapArticleId: recap_article_id&.to_s,
      highlightVideoId: highlight_video_id&.to_s,
      notes: notes.presence,
      position: position,
      createdAt: created_at&.iso8601,
      updatedAt: updated_at&.iso8601
    }
  end

  def label
    if edition_label.present?
      "#{year} #{edition_label}"
    elsif %w[maroon gold platinum].include?(bracket)
      "#{year} #{bracket.capitalize}"
    else
      year.to_s
    end
  end

  def champion_components
    champion_key.to_s.split("/").reject(&:blank?)
  end

  def credited_classes_json
    return [] unless ClassCohort.table_exists? && TournamentChampionCredit.table_exists?

    credits = if association(:tournament_champion_credits).loaded?
      loaded_credits_with_cohorts
    else
      tournament_champion_credits.ordered.to_a
    end

    credits.map(&:class_cohort).compact.map(&:api_json)
  end

  private

  def loaded_credits_with_cohorts
    credits = tournament_champion_credits.to_a
    preload_credit_cohorts(credits)
    credits.sort_by { |credit| [ credit.position, credit.class_cohort&.graduation_year || 0 ] }
  end

  def preload_credit_cohorts(credits)
    return if credits.empty? || credits.all? { |credit| credit.association(:class_cohort).loaded? }

    ActiveRecord::Associations::Preloader.new(records: credits, associations: :class_cohort).call
  end

  def normalize_keys
    self.edition_label = edition_label.to_s.strip
    self.champion_label = champion_label.to_s.strip
    self.runner_up_label = runner_up_label.to_s.strip.presence
    self.bracket = bracket.to_s.strip.presence || "overall"
    self.champion_key = self.class.canonical_key(champion_key.presence || champion_label)
    self.runner_up_key = self.class.canonical_key(runner_up_key.presence || runner_up_label)
    bracket_slug = bracket.present? && !%w[overall unknown].include?(bracket) ? bracket : nil
    self.slug = slug.to_s.strip.presence || [ year, edition_label.presence, bracket_slug ].compact.join("-").parameterize
  end

  def champion_credit_source_changed?
    previous_changes.key?("champion_key") || previous_changes.key?("champion_label") || previous_changes.key?("status")
  end

  def sync_champion_credits
    ClassArchive::SyncChampionCredits.call(self)
  end

  def cancelled?
    status == "cancelled"
  end

  def mvp_entries_json_shape
    unless mvp_entries_json.is_a?(Array)
      errors.add(:mvp_entries_json, "must be an array")
      return
    end

    if (tournament_id.nil? || tournament_inferred_from_year?) && mvp_entries_json.any?
      errors.add(:mvp_entries_json, "requires an explicit tournament")
    end
  end
end
