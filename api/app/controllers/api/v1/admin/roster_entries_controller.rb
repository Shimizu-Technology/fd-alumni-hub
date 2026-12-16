module Api
  module V1
    module Admin
      class RosterEntriesController < BaseController
        rescue_from ActiveRecord::RecordNotUnique do
          render json: { errors: [ "Roster entry already exists" ] }, status: :unprocessable_entity
        end

        def create
          return unless authorize_tournament!("schedule_and_teams", "edit", admin_tournament("schedule_and_teams")&.id)
          attrs = roster_entry_params
          team = Team.find(attrs.delete(:team_id))
          return unless authorize_record_season!("schedule_and_teams", "edit", team.tournament_id, admin_tournament("schedule_and_teams"))
          roster_entry = team.roster_entries.build(attrs)

          if roster_entry.save
            render json: { rosterEntry: roster_entry.api_json }, status: :created
          else
            render_errors(roster_entry)
          end
        end

        def bulk
          return unless authorize_tournament!("schedule_and_teams", "import", admin_tournament("schedule_and_teams")&.id)
          entries_payload = bulk_roster_entry_params
          return render json: { errors: [ "rosterEntries must be an array" ] }, status: :bad_request unless entries_payload

          team_ids = entries_payload.filter_map { |payload| roster_entry_attrs(payload)[:team_id] }
          Team.where(id: team_ids).distinct.pluck(:tournament_id).each do |id|
            return unless authorize_tournament!("schedule_and_teams", "import", id)
          end

          created = []
          errors = []

          begin
            RosterEntry.transaction do
              entries_payload.each_with_index do |payload, index|
                attrs = roster_entry_attrs(payload)
                team_id = attrs.delete(:team_id)
                team = team_id.present? ? admin_tournament("schedule_and_teams").teams.find_by(id: team_id) : nil

                if team.nil?
                  errors << { index: index, errors: [ "Team not found" ] }
                  next
                end

                roster_entry = team.roster_entries.build(attrs)
                if roster_entry.valid?
                  created << { index: index, roster_entry: roster_entry }
                else
                  errors << { index: index, errors: roster_entry.errors.full_messages }
                end
              end

              raise ActiveRecord::Rollback if errors.any?

              created.each do |entry|
                roster_entry = entry[:roster_entry]
                next if roster_entry.save

                errors << { index: entry[:index], errors: roster_entry.errors.full_messages.presence || [ "Unable to save roster entry" ] }
                raise ActiveRecord::Rollback
              end
            end
          rescue ActiveRecord::ActiveRecordError => e
            Rails.logger.warn("Bulk roster entry save failed: #{e.class}: #{e.message}")
            errors << { index: nil, errors: [ "Unable to save roster entries" ] } if errors.empty?
          end

          if errors.any?
            render json: { errors: errors }, status: :unprocessable_entity
          else
            roster_entries = created.map { |entry| entry[:roster_entry] }
            render json: { created: roster_entries.length, rosterEntries: roster_entries.map(&:api_json) }, status: :created
          end
        end

        def update
          return unless authorize_tournament!("schedule_and_teams", "edit", admin_tournament("schedule_and_teams")&.id)
          roster_entry = RosterEntry.includes(:team).find(params[:id])
          return unless authorize_record_season!("schedule_and_teams", "edit", roster_entry.team.tournament_id, admin_tournament("schedule_and_teams"))

          if roster_entry.update(roster_entry_params.except(:team_id))
            render json: { rosterEntry: roster_entry.api_json }
          else
            render_errors(roster_entry)
          end
        end

        def destroy
          return unless authorize_tournament!("schedule_and_teams", "edit", admin_tournament("schedule_and_teams")&.id)
          roster_entry = RosterEntry.includes(:team).find(params[:id])
          return unless authorize_record_season!("schedule_and_teams", "edit", roster_entry.team.tournament_id, admin_tournament("schedule_and_teams"))

          deactivated = roster_entry.with_lock do
            if roster_entry.player_game_stats.exists?
              roster_entry.update!(active: false)
              true
            else
              roster_entry.destroy!
              false
            end
          end

          if deactivated
            render json: {
              rosterEntry: roster_entry.api_json, deactivated: true,
              message: "Player has recorded box score stats and was deactivated to preserve history."
            }
          else
            head :no_content
          end
        end

        private

        def roster_entry_params
          raw = params.fetch(:rosterEntry, params.fetch(:roster_entry, params))
          roster_entry_attrs(permit_roster_entry(raw))
        end

        def bulk_roster_entry_params
          raw_entries = params[:rosterEntries] || params[:roster_entries]
          return unless raw_entries.is_a?(Array)

          raw_entries.map { |entry| permit_roster_entry(entry) }
        end

        def permit_roster_entry(raw_entry)
          raw_hash = raw_entry.respond_to?(:to_unsafe_h) ? raw_entry.to_unsafe_h : raw_entry
          raw_hash = {} unless raw_hash.is_a?(Hash)
          ActionController::Parameters.new(raw_hash).permit(:team_id, :teamId, :name, :jersey_number, :jerseyNumber, :position, :nickname, :sort_order, :sortOrder, :active)
        end

        def roster_entry_attrs(permitted)
          attrs = {}
          assign_param(attrs, permitted, :team_id, :team_id, :teamId)
          assign_param(attrs, permitted, :name, :name)
          assign_param(attrs, permitted, :jersey_number, :jersey_number, :jerseyNumber)
          assign_param(attrs, permitted, :position, :position)
          assign_param(attrs, permitted, :nickname, :nickname)
          assign_param(attrs, permitted, :sort_order, :sort_order, :sortOrder)
          assign_param(attrs, permitted, :active, :active)
          attrs
        end
      end
    end
  end
end
