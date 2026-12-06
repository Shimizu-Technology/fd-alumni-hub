class BackfillUnboundTournamentPublicationPolicy < ActiveRecord::Migration[8.1]
  def up
    # Preserve historical unbound tournament behavior without ever inferring linked
    # player publication eligibility from historical public flags.
    execute <<~SQL
      UPDATE tournaments
      SET roster_publication_policy = 'legacy_public'
      WHERE roster_publication_policy = 'private'
        AND NOT EXISTS (
          SELECT 1
          FROM tournament_hafapass_bindings
          WHERE tournament_hafapass_bindings.tournament_id = tournaments.id
        );
    SQL
  end

  def down
    execute <<~SQL
      UPDATE tournaments
      SET roster_publication_policy = 'private'
      WHERE roster_publication_policy = 'legacy_public';
    SQL
  end
end
