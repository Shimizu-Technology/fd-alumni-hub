# Hub mapping and audit rollout

## p2.17 · PR #103

Run Rails' ordinary migrations with mapping, refresh and linked publication off. Phase 2 merges require Phase 1 acceptance. Migration `20261206002000` installs audit v9 and the binding before the remaining short table expands. The index migrations build concurrently, followed by constraint validation in `20261206002200`. The original name indexes protect old processes during the rollout. Mixed-version application instances can use the legacy columns and serializers for unbound seasons.

The backfill grants `legacy_public` only to existing unbound seasons with a published schedule or completed status. Roster entries still default to private and held. Data rollback reverses qualifying unbound rows still marked as backfilled. An explicit policy assignment clears that provenance, even when the value stays the same. Archive provenance remains through a data-only rollback. Existing champions that match the bundled archive slug, source and season year are treated as inferred. Unbundled historical imports with unknown provenance need review before linking an overlapping year.

Audit v9 uses local IDs for both linked roster and stat images. Private game and champion captures omit highlights, notes and free-form context. A private capture marks the record for future audit classification, and parent changes carry that protection forward. The audit retains the trusted staff ID and uses closed actor and action values. Explicit champion confirmation clears inferred-year provenance, including confirmation in the same season. The audit records that transition using local IDs and the provenance flag, and subsequent archive imports preserve the assignment. Binding identity, deletion and truncation are guarded. Preserve the binding when archiving or masking a season.

Audit captures and topology changes coordinate on the affected game, roster, team, tournament and archive year. Ordinary scoring and bracket advancement can proceed alongside unrelated writes. Competing topology changes and stale snapshots can raise a PostgreSQL lock or serialization error. Retry the enclosing transaction. The initial audit guard install takes a short DDL lock on the audit table and can fail while an old writer is active. Retry the migration after the writer commits. Backfill checks each qualifying tournament against binding creation.

## Before the first link

1. Deploy and validate p2.17 through `20261206002200` and the p2.18 public privacy release with refresh and mapping disabled. Verify the installed audit function reports v9, the floor guard is active, and the public privacy rollout has passed acceptance.
2. Drain every pre-p2.17 name validator and archive importer, including workers, scheduled jobs and open operators' sessions. Record the drained builds and the v9-capable p2.18 rollback build SHA.
3. Apply separately reviewed `20261206002300` on the normal Rails migration path. That contract must verify these four PostgreSQL indexes are on the named tables, valid, ready, live, immediate and unique, with the exact btree keys and predicates shown. A matching name alone is insufficient.

   | Table | Index | Keys | Predicate |
   | --- | --- | --- | --- |
   | `teams` | `index_teams_on_hafapass_team_id` | `hafapass_team_id` | `hafapass_team_id IS NOT NULL` |
   | `teams` | `index_teams_on_tournament_and_display_name_unlinked` | `tournament_id, display_name` | `hafapass_team_id IS NULL` |
   | `roster_entries` | `index_roster_entries_on_expected_hafapass_player_id` | `expected_hafapass_player_id` | `expected_hafapass_player_id IS NOT NULL` |
   | `roster_entries` | `index_roster_entries_on_team_and_lower_name_unlinked` | `team_id, lower(btrim(name::text))` | `expected_hafapass_player_id IS NULL` |

   Only that separate contract may drop `index_teams_on_tournament_and_display_name` and `index_roster_entries_on_team_and_lower_name`. The p2.17 index downs check those full indexes against the corresponding name keys and an absent predicate before removing any scoped protection.
4. Enable the first linked writer only after the contract and designated writer release pass their acceptance checks. p2.19 owns snapshot revision, digest, timing, encrypted candidates, leases and sanitized refresh errors. It also owns team and roster source revisions and a guarded reconfiguration operation for a provably unused binding. The current binding identity, deletion and truncation guards stay in force until that operation is reviewed. p2.22 owns acceptance of individual highlight entries.

## Rollback

The earliest post-link code rollback is the accepted p2.18 public privacy build with audit v9 support and linked writers off. Keep the expanded schema and v9 capture during that rollback. Never run a legacy build's `db:prepare` or audit installer on the expanded database. The current installer's version selection follows the database floor. An independent audit insert trigger fails closed if an old capture function replaces v9.

Before the first link, ordinary Rails reversals can remove the expanded schema if no private audit captures or explicit publication settings require it. The v8 function is restored only after the binding and linked columns are gone. Fresh `db:prepare` and `db:schema:load` use the loaded floor. Use a new database for schema loads. After a first link or private capture, reversals that remove privacy protections fail closed.

The removed secondary migration path had its own version discovery and rollback commands. Its contract checks and rollback sequencing belong to the separate normal-path contract review. The known base dependency audit failure is tracked in Hub #104.
