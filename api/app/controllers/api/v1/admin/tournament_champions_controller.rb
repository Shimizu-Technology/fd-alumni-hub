module Api
  module V1
    module Admin
      class TournamentChampionsController < BaseController
        wrap_parameters false

        before_action :load_tournament
        before_action -> { authorize_tournament!("history_and_media", "view", @tournament.id) }, only: :index
        before_action -> { authorize_tournament!("history_and_media", "confirm_champions", @tournament.id) }, except: :index

        around_action :with_champion_audit, only: [ :create, :update, :destroy ]

        rescue_from ActiveRecord::RecordInvalid do |error|
          if error.record.errors.added?(:slug, :taken)
            render json: { errors: [ "A champion record already exists for that bracket and edition." ] }, status: :unprocessable_entity
          else
            render_errors(error.record)
          end
        end

        rescue_from ActiveRecord::RecordNotUnique do
          render json: { errors: [ "A champion record already exists for that bracket and edition." ] }, status: :unprocessable_entity
        end

        def index
          response.headers["Cache-Control"] = "no-store"
          render json: { champions: TournamentChampion.for_tournament(@tournament).includes(tournament_champion_credits: :class_cohort).ordered.map(&:api_json) }
        end

        def team_options
          render json: { teams: @tournament.teams.order(:display_name).distinct.pluck(:display_name) }
        end

        def create
          record = champions.new(champion_params.merge(source: "admin_confirmed", year: @tournament.year))
          record.slug = champion_slug(record)
          record.save!
          render_record(record, key: :champion, status: :created)
        end

        def update
          confirm_association = confirm_tournament_association?
          record = TournamentChampion.transaction do
            record = champions.lock.find(params[:id])
            record.assign_attributes(champion_params)
            record.champion_key = nil if record.will_save_change_to_champion_label?
            record.runner_up_key = nil if record.will_save_change_to_runner_up_label?
            if record.will_save_change_to_bracket? || record.will_save_change_to_edition_label?
              record.slug = champion_slug(record)
            end
            if confirm_association
              needs_confirmation = record.tournament_inferred_from_year? || Audit::ChampionProvenance.unconfirmed_bundled?(record)
              record.confirm_tournament_association
              if needs_confirmation
                record.updated_at = Time.current unless record.changed?
                Audit::Context.with(action_override: "tournament_confirmed") { record.save! }
              else
                record.save!
              end
            else
              if !record.tournament_inferred_from_year? && record.will_save_change_to_slug? &&
                  Audit::ChampionProvenance.unconfirmed_bundled?(record)
                record.tournament_inferred_from_year = true
              end
              record.save!
            end
            record
          end
          render_record(record.reload, key: :champion)
        end

        def destroy
          champions.find(params[:id]).destroy!
          head :no_content
        end

        private

        def with_champion_audit(&action)
          TournamentChampion.with_connection do
            Audit::Context.with(actor: current_user, &action)
          end
        end

        def load_tournament
          @tournament = Tournament.find(params[:tournament_id])
        end

        def champions
          TournamentChampion.where(tournament_id: @tournament.id)
        end

        def champion_slug(record)
          [ @tournament.year, @tournament.id, record.bracket.presence || "overall", record.edition_label.presence ].compact.join("-").parameterize
        end

        def raw_champion_params
          raw = params.fetch(:champion) { request.request_parameters }
          raise ActionController::BadRequest, "Invalid champion payload" unless raw.is_a?(ActionController::Parameters) || raw.is_a?(Hash)

          raw.is_a?(Hash) ? ActionController::Parameters.new(raw) : raw
        end

        def champion_params
          raw_champion_params.permit(:bracket, :editionLabel, :edition_label, :championLabel, :champion_label,
            :runnerUpLabel, :runner_up_label, :score, :status, :primary, :notes, :position,
            :mvpName, :mvp_name, :mvpNote, :mvp_note, :sourceUrl, :source_url)
            .to_h.transform_keys(&:underscore).symbolize_keys
        end

        CONFIRM_ASSOCIATION_KEYS = %w[confirmTournamentAssociation confirm_tournament_association].freeze
        CONFIRM_ASSOCIATION_MULTIPARAM_PATTERN = /\A(?:#{CONFIRM_ASSOCIATION_KEYS.join("|")})\(/.freeze

        def confirm_tournament_association?
          raw = raw_champion_params
          return false if raw.keys.any? { |key| CONFIRM_ASSOCIATION_MULTIPARAM_PATTERN.match?(key.to_s) }

          provided_keys = CONFIRM_ASSOCIATION_KEYS.select { |key| raw.key?(key) }
          return false if provided_keys.empty?

          provided_keys.all? do |key|
            value = raw[key]
            value == true || value == "true"
          end
        end
      end
    end
  end
end
