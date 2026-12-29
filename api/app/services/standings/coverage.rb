module Standings
  class Coverage
    def self.for(tournament, division_id: nil)
      return empty_payload unless tournament

      bundle = by_division(tournament)
      if division_id.present?
        bundle[:by_division][division_id.to_i] || empty_payload
      else
        bundle[:overall]
      end
    end

    def self.by_division(tournament)
      return { overall: empty_payload, by_division: {} } unless tournament

      games = tournament.games.pool_games
        .includes(:division_record, home_team: :division_record, away_team: :division_record)
        .to_a
        .select(&:standings_pool_eligible_schedule_game?)

      # A game between divisions counts in both divisions' tables, and once overall.
      grouped = Hash.new { |hash, division_id| hash[division_id] = [] }
      games.each { |game| game.standings_division_ids.each { |division_id| grouped[division_id] << game } }
      by_div = grouped.to_h { |division_id, div_games| [ division_id, summarize(div_games) ] }

      {
        overall: summarize(games),
        by_division: by_div
      }
    end

    def self.empty_payload
      {
        scoredPoolGames: 0,
        totalPoolGames: 0,
        scoredGames: 0,
        totalGames: 0,
        percent: 0
      }
    end

    class << self
      alias_method :empty, :empty_payload

      private

      def summarize(games)
        total = games.length
        scored = games.count(&:final_result?)
        percent = total.positive? ? ((scored.to_f / total) * 1000).round / 10.0 : 0

        {
          scoredPoolGames: scored,
          totalPoolGames: total,
          scoredGames: scored,
          totalGames: total,
          percent: percent
        }
      end
    end
  end
end
