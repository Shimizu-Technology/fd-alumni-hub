# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[8.1].define(version: 2026_12_06_002200) do
  # These are extensions that must be enabled in order to support this database
  enable_extension "pg_catalog.plpgsql"

  create_table "admin_whitelists", force: :cascade do |t|
    t.boolean "active", default: true, null: false
    t.datetime "created_at", null: false
    t.string "email", null: false
    t.string "legacy_id"
    t.text "notes"
    t.string "role", default: "admin", null: false
    t.datetime "updated_at", null: false
    t.index "lower((email)::text)", name: "index_admin_whitelists_on_lower_email", unique: true
    t.index ["legacy_id"], name: "index_admin_whitelists_on_legacy_id", unique: true, where: "(legacy_id IS NOT NULL)"
  end

  create_table "article_links", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.text "excerpt"
    t.string "image_url"
    t.string "legacy_id"
    t.datetime "published_at"
    t.string "source", null: false
    t.string "title", null: false
    t.bigint "tournament_id", null: false
    t.datetime "updated_at", null: false
    t.string "url", null: false
    t.bigint "game_id"
    t.string "kind", default: "recap", null: false
    t.string "division_slug"
    t.integer "photo_count"
    t.index ["game_id"], name: "index_article_links_on_game_id"
    t.index ["legacy_id"], name: "index_article_links_on_legacy_id", unique: true, where: "(legacy_id IS NOT NULL)"
    t.index ["tournament_id", "published_at"], name: "index_article_links_on_tournament_id_and_published_at"
    t.index ["tournament_id", "url"], name: "index_article_links_on_tournament_id_and_url", unique: true
    t.index ["tournament_id"], name: "index_article_links_on_tournament_id"
    t.check_constraint "kind::text = ANY (ARRAY['preview'::character varying, 'recap'::character varying, 'playoffs'::character varying, 'championship'::character varying, 'history'::character varying, 'event_page'::character varying]::text[])", name: "article_links_kind"
  end

  create_table "audit_checkpoints", force: :cascade do |t|
    t.bigint "first_audit_event_id", null: false
    t.bigint "last_audit_event_id", null: false
    t.bigint "event_count", null: false
    t.string "previous_digest"
    t.string "chain_digest", null: false
    t.string "hmac_signature"
    t.datetime "created_at", null: false
    t.index ["last_audit_event_id"], name: "index_audit_checkpoints_on_last_audit_event_id", unique: true
  end

  create_table "audit_events", force: :cascade do |t|
    t.datetime "occurred_at", default: -> { "CURRENT_TIMESTAMP" }, null: false
    t.string "operation_id", null: false
    t.string "actor_type", default: "system", null: false
    t.bigint "actor_id"
    t.string "actor_name"
    t.string "actor_email"
    t.string "actor_role"
    t.string "area", null: false
    t.string "action", null: false
    t.string "record_type", null: false
    t.string "record_id", null: false
    t.string "record_label"
    t.bigint "tournament_id"
    t.bigint "host_campaign_id"
    t.string "summary", null: false
    t.jsonb "before_json", default: {}, null: false
    t.jsonb "after_json", default: {}, null: false
    t.jsonb "metadata_json", default: {}, null: false
    t.string "reason"
    t.string "request_id"
    t.string "http_method"
    t.string "route_path"
    t.string "ip_address"
    t.bigint "legacy_finance_audit_event_id"
    t.index ["actor_id", "occurred_at"], name: "index_audit_events_on_actor_id_and_occurred_at"
    t.index ["area", "occurred_at"], name: "index_audit_events_on_area_and_occurred_at"
    t.index ["host_campaign_id", "occurred_at"], name: "index_audit_events_on_host_campaign_id_and_occurred_at"
    t.index ["legacy_finance_audit_event_id"], name: "index_audit_events_on_legacy_finance_audit_event_id", unique: true, where: "(legacy_finance_audit_event_id IS NOT NULL)"
    t.index ["occurred_at", "id"], name: "index_audit_events_on_occurred_at_and_id"
    t.index ["operation_id"], name: "index_audit_events_on_operation_id"
    t.index ["record_type", "record_id"], name: "index_audit_events_on_record_type_and_record_id"
    t.index ["tournament_id", "occurred_at"], name: "index_audit_events_on_tournament_id_and_occurred_at"
    t.check_constraint "actor_type::text = ANY (ARRAY['user'::character varying, 'system'::character varying, 'anonymous'::character varying]::text[])", name: "chk_audit_events_actor_type"
  end

  create_table "budget_lines", force: :cascade do |t|
    t.bigint "host_campaign_id", null: false
    t.string "kind", null: false
    t.string "category", null: false
    t.bigint "budget_cents", default: 0, null: false
    t.integer "position", default: 0, null: false
    t.text "notes"
    t.datetime "archived_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "host_campaign_id, kind, lower((category)::text)", name: "index_budget_lines_on_active_category_unique", unique: true, where: "(archived_at IS NULL)"
    t.index ["host_campaign_id"], name: "index_budget_lines_on_host_campaign_id"
    t.check_constraint "budget_cents >= 0", name: "chk_budget_lines_budget_cents_non_negative"
    t.check_constraint "kind::text = ANY (ARRAY['income'::character varying, 'expense'::character varying]::text[])", name: "chk_budget_lines_kind"
  end

  create_table "campaign_events", force: :cascade do |t|
    t.bigint "host_campaign_id", null: false
    t.string "kind", default: "fundraiser", null: false
    t.string "title", null: false
    t.datetime "starts_at"
    t.datetime "ends_at"
    t.string "date_label"
    t.string "venue"
    t.text "description"
    t.string "image_url"
    t.string "hafapass_event_id"
    t.string "hafapass_event_slug"
    t.string "hafapass_distribution_code"
    t.string "external_url"
    t.string "cta_label"
    t.string "status", default: "planned", null: false
    t.boolean "public_visible", default: true, null: false
    t.bigint "goal_cents"
    t.integer "position", default: 0, null: false
    t.datetime "archived_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.text "recap_notes"
    t.text "recap_highlights"
    t.string "raised_display"
    t.jsonb "recap_photos", default: [], null: false
    t.index ["host_campaign_id", "archived_at", "public_visible", "starts_at", "position"], name: "index_campaign_events_on_public_listing"
    t.index ["host_campaign_id"], name: "index_campaign_events_on_host_campaign_id"
    t.check_constraint "goal_cents IS NULL OR goal_cents >= 0", name: "chk_campaign_events_goal_cents_non_negative"
    t.check_constraint "kind::text = ANY (ARRAY['fundraiser'::character varying::text, 'host_night'::character varying::text, 'golf'::character varying::text, 'merch_drop'::character varying::text, 'meeting'::character varying::text, 'other'::character varying::text])", name: "chk_campaign_events_kind"
    t.check_constraint "status::text = ANY (ARRAY['planned'::character varying::text, 'open'::character varying::text, 'sold_out'::character varying::text, 'completed'::character varying::text, 'cancelled'::character varying::text])", name: "chk_campaign_events_status"
  end

  create_table "campaign_invitations", force: :cascade do |t|
    t.bigint "host_campaign_id", null: false
    t.string "email", null: false
    t.string "role", null: false
    t.bigint "invited_by_id", null: false
    t.datetime "accepted_at"
    t.bigint "accepted_by_user_id"
    t.datetime "revoked_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "host_campaign_id, lower((email)::text), role", name: "index_campaign_invitations_on_pending_unique", unique: true, where: "((accepted_at IS NULL) AND (revoked_at IS NULL))"
    t.index "lower((email)::text)", name: "index_campaign_invitations_on_pending_email", where: "((accepted_at IS NULL) AND (revoked_at IS NULL))"
    t.index ["accepted_by_user_id"], name: "index_campaign_invitations_on_accepted_by_user_id"
    t.index ["host_campaign_id"], name: "index_campaign_invitations_on_host_campaign_id"
    t.index ["invited_by_id"], name: "index_campaign_invitations_on_invited_by_id"
    t.check_constraint "NOT (accepted_at IS NOT NULL AND revoked_at IS NOT NULL)", name: "chk_campaign_invitations_mutually_exclusive_terminal_state"
    t.check_constraint "role::text = ANY (ARRAY['chair'::character varying::text, 'treasurer'::character varying::text, 'board'::character varying::text])", name: "chk_campaign_invitations_role"
  end

  create_table "campaign_memberships", force: :cascade do |t|
    t.bigint "host_campaign_id", null: false
    t.bigint "user_id", null: false
    t.string "role", null: false
    t.boolean "active", default: true, null: false
    t.bigint "invited_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["host_campaign_id", "user_id", "role"], name: "index_campaign_memberships_on_campaign_user_role", unique: true
    t.index ["host_campaign_id"], name: "index_campaign_memberships_on_host_campaign_id"
    t.index ["invited_by_id"], name: "index_campaign_memberships_on_invited_by_id"
    t.index ["user_id", "active"], name: "index_campaign_memberships_on_user_active"
    t.index ["user_id"], name: "index_campaign_memberships_on_user_id"
    t.check_constraint "role::text = ANY (ARRAY['chair'::character varying::text, 'treasurer'::character varying::text, 'board'::character varying::text])", name: "chk_campaign_memberships_role"
  end

  create_table "campaign_posts", force: :cascade do |t|
    t.bigint "host_campaign_id", null: false
    t.bigint "author_id"
    t.string "title", null: false
    t.text "body", null: false
    t.string "image_url"
    t.datetime "published_at"
    t.boolean "pinned", default: false, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["author_id"], name: "index_campaign_posts_on_author_id"
    t.index ["host_campaign_id", "pinned", "published_at"], name: "index_campaign_posts_on_campaign_pinned_published"
    t.index ["host_campaign_id"], name: "index_campaign_posts_on_host_campaign_id"
  end

  create_table "class_cohorts", force: :cascade do |t|
    t.string "key", null: false
    t.integer "graduation_year", null: false
    t.string "display_name", null: false
    t.string "short_label", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["graduation_year"], name: "index_class_cohorts_on_graduation_year", unique: true
    t.index ["key"], name: "index_class_cohorts_on_key", unique: true
  end

  create_table "content_ingest_items", force: :cascade do |t|
    t.string "confidence"
    t.datetime "created_at", null: false
    t.text "excerpt"
    t.string "image_url"
    t.string "imported_to_id"
    t.string "kind", null: false
    t.string "legacy_id"
    t.text "notes"
    t.string "source", null: false
    t.string "status", default: "pending", null: false
    t.string "title", null: false
    t.bigint "tournament_id", null: false
    t.datetime "updated_at", null: false
    t.string "url", null: false
    t.index ["legacy_id"], name: "index_content_ingest_items_on_legacy_id", unique: true, where: "(legacy_id IS NOT NULL)"
    t.index ["source", "status"], name: "index_content_ingest_items_on_source_and_status"
    t.index ["tournament_id", "status", "kind"], name: "index_ingest_on_tournament_status_kind"
    t.index ["tournament_id", "url"], name: "index_ingest_on_tournament_and_url", unique: true
    t.index ["tournament_id"], name: "index_content_ingest_items_on_tournament_id"
  end

  create_table "divisions", force: :cascade do |t|
    t.string "name", null: false
    t.string "slug", null: false
    t.integer "starts_year"
    t.integer "position", default: 0, null: false
    t.boolean "active", default: true, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "tournament_id", null: false
    t.boolean "counts_for_standings", default: true, null: false
    t.index "tournament_id, lower((name)::text)", name: "index_divisions_on_tournament_and_lower_name", unique: true
    t.index ["active", "starts_year", "position"], name: "index_divisions_on_active_and_starts_year_and_position"
    t.index ["tournament_id", "active", "position"], name: "index_divisions_on_tournament_active_position"
    t.index ["tournament_id", "slug"], name: "index_divisions_on_tournament_and_slug", unique: true
    t.index ["tournament_id"], name: "index_divisions_on_tournament_id"
  end

  create_table "finance_audit_events", force: :cascade do |t|
    t.bigint "host_campaign_id", null: false
    t.bigint "actor_id", null: false
    t.string "record_type", null: false
    t.bigint "record_id", null: false
    t.string "action", null: false
    t.jsonb "changes_json", default: {}, null: false
    t.string "reason"
    t.string "ip_address"
    t.datetime "created_at", null: false
    t.index ["actor_id"], name: "index_finance_audit_events_on_actor_id"
    t.index ["host_campaign_id", "created_at"], name: "index_finance_audit_events_on_campaign_and_created_at", order: { created_at: :desc }
    t.index ["host_campaign_id"], name: "index_finance_audit_events_on_host_campaign_id"
    t.index ["record_type", "record_id"], name: "index_finance_audit_events_on_record"
  end

  create_table "game_day_notes", force: :cascade do |t|
    t.bigint "tournament_id", null: false
    t.date "date", null: false
    t.string "host_class"
    t.text "food_menu"
    t.text "announcement"
    t.text "sponsor_shoutout"
    t.boolean "active", default: true, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.jsonb "menu_items", default: [], null: false
    t.jsonb "special_events", default: [], null: false
    t.jsonb "host_spotlight", default: {}, null: false
    t.string "status", default: "published", null: false
    t.datetime "published_at"
    t.integer "lock_version", default: 0, null: false
    t.jsonb "photos", default: [], null: false
    t.index ["date", "active"], name: "index_game_day_notes_on_date_and_active"
    t.index ["tournament_id", "date"], name: "index_game_day_notes_on_tournament_id_and_date", unique: true
    t.index ["tournament_id"], name: "index_game_day_notes_on_tournament_id"
  end

  create_table "games", force: :cascade do |t|
    t.integer "away_score"
    t.bigint "away_team_id", null: false
    t.string "bracket_code"
    t.datetime "created_at", null: false
    t.string "division"
    t.integer "home_score"
    t.bigint "home_team_id", null: false
    t.string "legacy_id"
    t.text "notes"
    t.boolean "placeholder", default: false, null: false
    t.datetime "start_time", null: false
    t.string "status", default: "scheduled", null: false
    t.string "stream_url"
    t.string "ticket_url"
    t.bigint "tournament_id", null: false
    t.datetime "updated_at", null: false
    t.string "venue"
    t.bigint "division_id"
    t.string "phase", default: "pool", null: false
    t.string "game_number"
    t.string "bracket_round"
    t.integer "bracket_slot"
    t.bigint "next_game_id"
    t.string "next_game_slot"
    t.string "status_note"
    t.integer "lock_version", default: 0, null: false
    t.string "last_score_mutation_id"
    t.string "last_score_mutation_digest"
    t.bigint "score_updated_by_id"
    t.datetime "score_updated_at"
    t.string "result_outcome"
    t.bigint "official_winner_team_id"
    t.boolean "bracket_needs_review", default: false, null: false
    t.string "bracket_exception_note"
    t.string "box_score_status", default: "none", null: false
    t.string "box_score_coverage"
    t.datetime "box_score_published_at"
    t.bigint "box_score_updated_by_id"
    t.jsonb "top_performers_json", default: [], null: false
    t.jsonb "top_performer_entries_json", default: [], null: false
    t.index "tournament_id, lower((game_number)::text)", name: "index_games_on_tournament_game_number_unique", unique: true, where: "(game_number IS NOT NULL)"
    t.index ["away_team_id"], name: "index_games_on_away_team_id"
    t.index ["box_score_updated_by_id"], name: "index_games_on_box_score_updated_by_id"
    t.index ["division_id"], name: "index_games_on_division_id"
    t.index ["home_team_id"], name: "index_games_on_home_team_id"
    t.index ["legacy_id"], name: "index_games_on_legacy_id", unique: true, where: "(legacy_id IS NOT NULL)"
    t.index ["next_game_id", "next_game_slot"], name: "index_games_on_next_game_slot_unique", unique: true, where: "(next_game_id IS NOT NULL)"
    t.index ["next_game_id"], name: "index_games_on_next_game_id"
    t.index ["official_winner_team_id"], name: "index_games_on_official_winner_team_id"
    t.index ["score_updated_by_id"], name: "index_games_on_score_updated_by_id"
    t.index ["status"], name: "index_games_on_status"
    t.index ["tournament_id", "division"], name: "index_games_on_tournament_id_and_division"
    t.index ["tournament_id", "division_id", "phase", "bracket_round", "bracket_slot"], name: "index_games_on_tournament_bracket"
    t.index ["tournament_id", "phase", "start_time"], name: "index_games_on_tournament_phase_start"
    t.index ["tournament_id", "placeholder"], name: "index_games_on_tournament_id_and_placeholder"
    t.index ["tournament_id", "start_time"], name: "index_games_on_tournament_id_and_start_time"
    t.index ["tournament_id"], name: "index_games_on_tournament_id"
    t.check_constraint "box_score_coverage::text = ANY (ARRAY['selected_scorers'::character varying, 'full_box_score'::character varying]::text[])", name: "games_box_score_coverage"
    t.check_constraint "box_score_status::text = ANY (ARRAY['none'::character varying, 'draft'::character varying, 'published'::character varying, 'needs_review'::character varying]::text[])", name: "games_box_score_status"
    t.check_constraint "bracket_round IS NULL OR (bracket_round::text = ANY (ARRAY['play_in'::character varying, 'round_of_16'::character varying, 'quarterfinal'::character varying, 'semifinal'::character varying, 'final'::character varying, 'third_place'::character varying]::text[]))", name: "chk_games_bracket_round"
    t.check_constraint "bracket_slot IS NULL OR bracket_slot > 0", name: "chk_games_bracket_slot_positive"
    t.check_constraint "jsonb_typeof(top_performer_entries_json) = 'array'::text", name: "chk_games_top_performer_entries_json_array"
    t.check_constraint "next_game_id IS NULL OR (next_game_slot::text = ANY (ARRAY['home'::character varying, 'away'::character varying]::text[]))", name: "chk_games_next_game_slot_consistency"
    t.check_constraint "next_game_id IS NULL OR next_game_id <> id", name: "chk_games_next_game_not_self"
    t.check_constraint "phase::text = ANY (ARRAY['pool'::character varying, 'playoff'::character varying, 'fatherson'::character varying, 'exhibition'::character varying]::text[])", name: "chk_games_phase"
    t.check_constraint "status::text = ANY (ARRAY['scheduled'::character varying, 'live'::character varying, 'final'::character varying, 'delayed'::character varying, 'postponed'::character varying, 'cancelled'::character varying]::text[])", name: "chk_games_status"
  end

  create_table "hafapass_event_snapshots", force: :cascade do |t|
    t.string "organizer_slug", null: false
    t.jsonb "payload_json", default: [], null: false
    t.datetime "fetched_at"
    t.datetime "refreshing_until"
    t.string "last_error"
    t.datetime "last_error_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["organizer_slug"], name: "index_hafapass_event_snapshots_on_organizer_slug", unique: true
  end

  create_table "host_campaigns", force: :cascade do |t|
    t.bigint "tournament_id", null: false
    t.bigint "class_cohort_id", null: false
    t.string "slug", null: false
    t.string "title", null: false
    t.string "tagline"
    t.text "description"
    t.string "status", default: "draft", null: false
    t.boolean "featured", default: false, null: false
    t.bigint "goal_cents", null: false
    t.datetime "countdown_target_at"
    t.string "countdown_label"
    t.string "hero_image_url"
    t.string "donation_url"
    t.text "donation_instructions"
    t.string "golf_url"
    t.string "hafapass_organizer_slug"
    t.string "hafapass_tournament_organizer_slug"
    t.string "hafapass_distribution_code"
    t.bigint "fdaa_upfront_cents", default: 0, null: false
    t.integer "fdaa_ticket_share_bps", default: 0, null: false
    t.boolean "public_meter_enabled", default: false, null: false
    t.boolean "include_fdaa_in_public_meter", default: false, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["class_cohort_id"], name: "index_host_campaigns_on_class_cohort_id"
    t.index ["featured"], name: "index_host_campaigns_on_single_featured", unique: true, where: "(featured = true)"
    t.index ["slug"], name: "index_host_campaigns_on_slug", unique: true
    t.index ["status", "created_at"], name: "index_host_campaigns_on_status_and_created_at"
    t.index ["tournament_id"], name: "index_host_campaigns_on_tournament_id", unique: true
    t.check_constraint "NOT featured OR (status::text = ANY (ARRAY['active'::character varying::text, 'closing'::character varying::text]))", name: "chk_host_campaigns_featured_status"
    t.check_constraint "fdaa_ticket_share_bps >= 0 AND fdaa_ticket_share_bps <= 10000", name: "chk_host_campaigns_fdaa_ticket_share_bps_range"
    t.check_constraint "fdaa_upfront_cents >= 0", name: "chk_host_campaigns_fdaa_upfront_non_negative"
    t.check_constraint "goal_cents > 0", name: "chk_host_campaigns_goal_cents_positive"
    t.check_constraint "status::text = ANY (ARRAY['draft'::character varying::text, 'active'::character varying::text, 'closing'::character varying::text, 'archived'::character varying::text])", name: "chk_host_campaigns_status"
  end

  create_table "ledger_entries", force: :cascade do |t|
    t.bigint "host_campaign_id", null: false
    t.string "entry_type", null: false
    t.bigint "amount_cents", null: false
    t.date "entry_date", null: false
    t.bigint "budget_line_id"
    t.bigint "campaign_event_id"
    t.bigint "sponsor_id"
    t.bigint "pledge_id"
    t.string "source", null: false
    t.string "payment_method", null: false
    t.string "counterparty", null: false
    t.text "description"
    t.string "reference_number"
    t.string "paid_by"
    t.bigint "paid_by_user_id"
    t.string "reimbursement_status", default: "not_applicable", null: false
    t.bigint "reimbursement_approved_by_id"
    t.date "reimbursed_at"
    t.string "reimbursement_reference"
    t.string "receipt_key"
    t.string "receipt_filename"
    t.string "receipt_content_type"
    t.integer "receipt_byte_size"
    t.bigint "recorded_by_id", null: false
    t.datetime "voided_at"
    t.bigint "voided_by_id"
    t.string "void_reason"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["budget_line_id"], name: "index_ledger_entries_on_budget_line_id"
    t.index ["campaign_event_id"], name: "index_ledger_entries_on_campaign_event_id"
    t.index ["host_campaign_id", "entry_type", "voided_at"], name: "index_ledger_entries_on_campaign_type_voided"
    t.index ["host_campaign_id", "reimbursement_status", "voided_at"], name: "index_ledger_entries_on_campaign_reimbursement_voided"
    t.index ["host_campaign_id", "voided_at", "entry_date"], name: "index_ledger_entries_on_campaign_voided_date"
    t.index ["host_campaign_id"], name: "index_ledger_entries_on_host_campaign_id"
    t.index ["paid_by_user_id"], name: "index_ledger_entries_on_paid_by_user_id"
    t.index ["pledge_id", "voided_at"], name: "index_ledger_entries_on_pledge_voided"
    t.index ["pledge_id"], name: "index_ledger_entries_on_pledge_id"
    t.index ["receipt_key"], name: "index_ledger_entries_on_receipt_key_unique", unique: true, where: "(receipt_key IS NOT NULL)"
    t.index ["recorded_by_id"], name: "index_ledger_entries_on_recorded_by_id"
    t.index ["reimbursement_approved_by_id"], name: "index_ledger_entries_on_reimbursement_approved_by_id"
    t.index ["sponsor_id"], name: "index_ledger_entries_on_sponsor_id"
    t.index ["voided_by_id"], name: "index_ledger_entries_on_voided_by_id"
    t.check_constraint "(receipt_key IS NULL) = (receipt_filename IS NULL) AND (receipt_key IS NULL) = (receipt_content_type IS NULL) AND (receipt_key IS NULL) = (receipt_byte_size IS NULL)", name: "chk_ledger_entries_receipt_all_or_nothing"
    t.check_constraint "(voided_at IS NULL) = (voided_by_id IS NULL) AND (voided_at IS NULL) = (void_reason IS NULL)", name: "chk_ledger_entries_void_consistency"
    t.check_constraint "amount_cents > 0", name: "chk_ledger_entries_amount_cents_positive"
    t.check_constraint "entry_type::text <> 'income'::text OR reimbursement_status::text = 'not_applicable'::text AND paid_by_user_id IS NULL", name: "chk_ledger_entries_income_no_reimbursement"
    t.check_constraint "entry_type::text = 'income'::text AND (source::text = ANY (ARRAY['fundraiser_gross'::character varying, 'fundraiser_net'::character varying, 'sponsorship'::character varying, 'donation'::character varying, 'fdaa_allocation'::character varying, 'ticket_share'::character varying, 'merch'::character varying, 'golf_net'::character varying, 'other_income'::character varying]::text[])) OR entry_type::text = 'expense'::text AND (source::text = ANY (ARRAY['event_expense'::character varying, 'merch_cost'::character varying, 'venue_ops'::character varying, 'refund'::character varying, 'other_expense'::character varying]::text[]))", name: "chk_ledger_entries_source_matches_type"
    t.check_constraint "entry_type::text = ANY (ARRAY['income'::character varying, 'expense'::character varying]::text[])", name: "chk_ledger_entries_entry_type"
    t.check_constraint "payment_method::text = ANY (ARRAY['cash'::character varying, 'paypal'::character varying, 'check'::character varying, 'bank_transfer'::character varying, 'fdaa'::character varying, 'hafapass_payout'::character varying, 'golf_payout'::character varying, 'card'::character varying, 'other'::character varying]::text[])", name: "chk_ledger_entries_payment_method"
    t.check_constraint "receipt_byte_size IS NULL OR receipt_byte_size > 0", name: "chk_ledger_entries_receipt_byte_size_positive"
    t.check_constraint "reimbursed_at IS NULL OR reimbursement_status::text = 'reimbursed'::text", name: "chk_ledger_entries_reimbursed_at_status"
    t.check_constraint "reimbursement_approved_by_id IS NULL OR paid_by_user_id IS NULL OR reimbursement_approved_by_id <> paid_by_user_id", name: "chk_ledger_entries_approver_not_payer"
    t.check_constraint "reimbursement_status::text = ANY (ARRAY['not_applicable'::character varying, 'requested'::character varying, 'approved'::character varying, 'reimbursed'::character varying]::text[])", name: "chk_ledger_entries_reimbursement_status"
  end

  create_table "media_assets", force: :cascade do |t|
    t.string "article_url"
    t.text "caption"
    t.datetime "created_at", null: false
    t.string "image_url"
    t.string "legacy_id"
    t.string "source", null: false
    t.string "tags"
    t.datetime "taken_at"
    t.string "title", null: false
    t.bigint "tournament_id", null: false
    t.datetime "updated_at", null: false
    t.bigint "game_id"
    t.string "media_type", default: "photo", null: false
    t.string "video_url"
    t.string "video_provider"
    t.string "external_video_id"
    t.integer "duration_seconds"
    t.string "division_slug"
    t.index ["game_id"], name: "index_media_assets_on_game_id"
    t.index ["legacy_id"], name: "index_media_assets_on_legacy_id", unique: true, where: "(legacy_id IS NOT NULL)"
    t.index ["tournament_id", "external_video_id"], name: "index_media_assets_on_tournament_and_external_video_id", unique: true, where: "(external_video_id IS NOT NULL)"
    t.index ["tournament_id", "image_url"], name: "index_media_assets_on_tournament_id_and_image_url"
    t.index ["tournament_id", "source", "taken_at"], name: "index_media_assets_on_tournament_id_and_source_and_taken_at"
    t.index ["tournament_id"], name: "index_media_assets_on_tournament_id"
    t.check_constraint "media_type::text = ANY (ARRAY['photo'::character varying, 'video'::character varying, 'gallery'::character varying]::text[])", name: "media_assets_media_type"
  end

  create_table "pending_receipt_uploads", force: :cascade do |t|
    t.bigint "host_campaign_id", null: false
    t.bigint "uploaded_by_id", null: false
    t.string "upload_token", null: false
    t.string "s3_key", null: false
    t.string "original_filename", null: false
    t.string "expected_content_type", null: false
    t.datetime "expires_at", null: false
    t.datetime "attached_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["host_campaign_id", "attached_at", "expires_at"], name: "index_pending_receipt_uploads_on_campaign_state"
    t.index ["host_campaign_id"], name: "index_pending_receipt_uploads_on_host_campaign_id"
    t.index ["s3_key"], name: "index_pending_receipt_uploads_on_s3_key", unique: true
    t.index ["upload_token"], name: "index_pending_receipt_uploads_on_upload_token", unique: true
    t.index ["uploaded_by_id"], name: "index_pending_receipt_uploads_on_uploaded_by_id"
  end

  create_table "permission_grants", force: :cascade do |t|
    t.bigint "user_id"
    t.string "email", null: false
    t.string "scope_type", null: false
    t.bigint "scope_id"
    t.string "capability", null: false
    t.jsonb "actions", default: [], null: false
    t.string "preset_key"
    t.bigint "granted_by_id"
    t.datetime "accepted_at"
    t.datetime "revoked_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["email", "revoked_at"], name: "index_permission_grants_on_email_and_revoked_at"
    t.index ["email"], name: "index_permission_grants_on_email"
    t.index ["granted_by_id"], name: "index_permission_grants_on_granted_by_id"
    t.index ["scope_type", "scope_id", "capability"], name: "idx_on_scope_type_scope_id_capability_156cbc0b1d"
    t.index ["user_id", "revoked_at"], name: "index_permission_grants_on_user_id_and_revoked_at"
    t.index ["user_id"], name: "index_permission_grants_on_user_id"
    t.check_constraint "email::text = lower(email::text)", name: "permission_grants_lowercase_email"
    t.check_constraint "scope_type::text = 'site'::text AND scope_id IS NULL OR (scope_type::text = ANY (ARRAY['tournament'::character varying, 'campaign'::character varying]::text[])) AND scope_id IS NOT NULL", name: "permission_grants_valid_scope"
  end

  create_table "player_game_stats", force: :cascade do |t|
    t.bigint "game_id", null: false
    t.bigint "roster_entry_id", null: false
    t.bigint "team_id", null: false
    t.string "player_name_snapshot", null: false
    t.string "jersey_number_snapshot"
    t.integer "points"
    t.integer "rebounds"
    t.integer "assists"
    t.integer "steals"
    t.integer "blocks"
    t.integer "three_pointers_made"
    t.integer "fouls"
    t.integer "minutes"
    t.text "notes"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["game_id", "roster_entry_id"], name: "index_player_game_stats_on_game_id_and_roster_entry_id", unique: true
    t.index ["roster_entry_id"], name: "index_player_game_stats_on_roster_entry_id"
    t.index ["team_id", "game_id"], name: "index_player_game_stats_on_team_id_and_game_id"
  end

  create_table "pledges", force: :cascade do |t|
    t.bigint "host_campaign_id", null: false
    t.bigint "sponsor_id"
    t.string "donor_name", null: false
    t.string "contact_info"
    t.string "tier"
    t.boolean "is_in_kind", default: false, null: false
    t.bigint "promised_cents", null: false
    t.date "due_on"
    t.string "status", default: "promised", null: false
    t.text "notes"
    t.bigint "recorded_by_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["host_campaign_id", "status", "due_on"], name: "index_pledges_on_campaign_status_due"
    t.index ["host_campaign_id"], name: "index_pledges_on_host_campaign_id"
    t.index ["recorded_by_id"], name: "index_pledges_on_recorded_by_id"
    t.index ["sponsor_id"], name: "index_pledges_on_sponsor_id"
    t.check_constraint "promised_cents > 0", name: "chk_pledges_promised_cents_positive"
    t.check_constraint "status::text = ANY (ARRAY['promised'::character varying, 'partial'::character varying, 'fulfilled'::character varying, 'cancelled'::character varying]::text[])", name: "chk_pledges_status"
  end

  create_table "prediction_polls", force: :cascade do |t|
    t.bigint "tournament_id", null: false
    t.bigint "game_id"
    t.string "poll_type", null: false
    t.string "question", null: false
    t.string "status", default: "open", null: false
    t.boolean "show_results", default: true, null: false
    t.datetime "closes_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["game_id", "poll_type"], name: "index_prediction_polls_on_game_id_and_poll_type", unique: true, where: "(game_id IS NOT NULL)"
    t.index ["game_id"], name: "index_prediction_polls_on_game_id"
    t.index ["status", "closes_at"], name: "index_prediction_polls_on_status_and_closes_at"
    t.index ["tournament_id", "poll_type"], name: "index_prediction_polls_on_unique_tournament_poll", unique: true, where: "((poll_type)::text = 'tournament'::text)"
    t.index ["tournament_id"], name: "index_prediction_polls_on_tournament_id"
  end

  create_table "prediction_votes", force: :cascade do |t|
    t.bigint "prediction_poll_id", null: false
    t.bigint "team_id", null: false
    t.string "voter_token_hash", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["prediction_poll_id", "team_id"], name: "index_prediction_votes_on_prediction_poll_id_and_team_id"
    t.index ["prediction_poll_id", "voter_token_hash"], name: "index_prediction_votes_on_poll_and_token_hash", unique: true
    t.index ["prediction_poll_id"], name: "index_prediction_votes_on_prediction_poll_id"
    t.index ["team_id"], name: "index_prediction_votes_on_team_id"
  end

  create_table "roster_entries", force: :cascade do |t|
    t.bigint "team_id", null: false
    t.string "name", null: false
    t.string "jersey_number"
    t.string "position"
    t.string "nickname"
    t.integer "sort_order", default: 0, null: false
    t.boolean "active", default: true, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "external_player_id"
    t.string "source_status"
    t.string "source_revision"
    t.string "clearance_status"
    t.boolean "publication_hold", default: true, null: false
    t.datetime "erased_at"
    t.boolean "mapping_conflict", default: false, null: false
    t.string "mapping_conflict_reason"
    t.string "publication_status", default: "private", null: false
    t.datetime "published_at"
    t.bigint "published_by_id"
    t.index "team_id, lower(btrim((name)::text))", name: "index_roster_entries_on_team_and_lower_name", unique: true
    t.index "team_id, lower(btrim((name)::text))", name: "index_roster_entries_on_team_and_lower_name_unlinked", unique: true, where: "(external_player_id IS NULL)"
    t.index ["external_player_id"], name: "index_roster_entries_on_external_player_id", unique: true, where: "(external_player_id IS NOT NULL)"
    t.index ["published_by_id"], name: "index_roster_entries_on_published_by_id"
    t.index ["team_id", "active", "sort_order"], name: "index_roster_entries_on_team_id_and_active_and_sort_order"
    t.index ["team_id", "name"], name: "index_roster_entries_on_team_id_and_name"
    t.index ["team_id"], name: "index_roster_entries_on_team_id"
    t.check_constraint "clearance_status IS NULL OR (clearance_status::text = ANY (ARRAY['cleared'::character varying, 'pending'::character varying, 'ineligible'::character varying, 'withdrawn'::character varying]::text[]))", name: "chk_roster_entries_clearance_status"
    t.check_constraint "external_player_id IS NULL OR btrim(external_player_id::text) <> ''::text", name: "chk_roster_entries_external_player_id_not_blank"
    t.check_constraint "publication_status::text = ANY (ARRAY['private'::character varying, 'published'::character varying, 'unpublished'::character varying]::text[])", name: "chk_roster_entries_publication_status"
    t.check_constraint "source_status IS NULL OR (source_status::text = ANY (ARRAY['active'::character varying, 'withdrawn'::character varying, 'removed'::character varying]::text[]))", name: "chk_roster_entries_source_status"
  end

  create_table "score_correction_requests", force: :cascade do |t|
    t.bigint "tournament_id", null: false
    t.bigint "game_id", null: false
    t.bigint "requested_by_id", null: false
    t.bigint "resolved_by_id"
    t.string "status", default: "pending", null: false
    t.integer "proposed_home_score"
    t.integer "proposed_away_score"
    t.string "proposed_status", default: "final", null: false
    t.string "proposed_result_outcome"
    t.bigint "proposed_official_winner_team_id"
    t.string "proposed_status_note"
    t.integer "base_lock_version"
    t.text "reason", null: false
    t.text "resolution_note"
    t.datetime "resolved_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["game_id", "status"], name: "index_score_correction_requests_on_game_id_and_status"
    t.index ["game_id"], name: "index_score_correction_requests_on_game_id"
    t.index ["proposed_official_winner_team_id"], name: "idx_on_proposed_official_winner_team_id_47dc2a2793"
    t.index ["requested_by_id"], name: "index_score_correction_requests_on_requested_by_id"
    t.index ["resolved_by_id"], name: "index_score_correction_requests_on_resolved_by_id"
    t.index ["tournament_id", "status"], name: "index_score_correction_requests_on_tournament_id_and_status"
    t.index ["tournament_id"], name: "index_score_correction_requests_on_tournament_id"
  end

  create_table "score_mutations", force: :cascade do |t|
    t.bigint "actor_id", null: false
    t.bigint "game_id", null: false
    t.string "client_mutation_id", null: false
    t.string "payload_digest", null: false
    t.jsonb "result_snapshot", default: {}, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["actor_id", "game_id", "client_mutation_id"], name: "index_score_mutations_on_actor_game_and_client_id", unique: true
    t.index ["actor_id"], name: "index_score_mutations_on_actor_id"
    t.index ["game_id"], name: "index_score_mutations_on_game_id"
  end

  create_table "site_publications", force: :cascade do |t|
    t.integer "version_number", null: false
    t.string "mode", null: false
    t.bigint "tournament_id"
    t.bigint "host_campaign_id"
    t.jsonb "section_overrides", default: {}, null: false
    t.string "recap_headline"
    t.text "recap_summary"
    t.boolean "handoff_banner_enabled", default: false, null: false
    t.bigint "published_by_id"
    t.datetime "published_at", null: false
    t.bigint "restored_from_id"
    t.boolean "current", default: false, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["current"], name: "index_site_publications_on_current", unique: true, where: "(current = true)"
    t.index ["host_campaign_id"], name: "index_site_publications_on_host_campaign_id"
    t.index ["published_by_id"], name: "index_site_publications_on_published_by_id"
    t.index ["restored_from_id"], name: "index_site_publications_on_restored_from_id"
    t.index ["tournament_id"], name: "index_site_publications_on_tournament_id"
    t.index ["version_number"], name: "index_site_publications_on_version_number", unique: true
  end

  create_table "sponsors", force: :cascade do |t|
    t.boolean "active", default: true, null: false
    t.datetime "created_at", null: false
    t.string "legacy_id"
    t.string "logo_url"
    t.string "name", null: false
    t.integer "position", default: 0, null: false
    t.string "target_url"
    t.string "tier", default: "community", null: false
    t.bigint "tournament_id", null: false
    t.datetime "updated_at", null: false
    t.text "description"
    t.index ["legacy_id"], name: "index_sponsors_on_legacy_id", unique: true, where: "(legacy_id IS NOT NULL)"
    t.index ["tournament_id", "active", "position"], name: "index_sponsors_on_tournament_id_and_active_and_position"
    t.index ["tournament_id", "active", "tier", "position"], name: "index_sponsors_on_tournament_active_tier_position"
    t.index ["tournament_id"], name: "index_sponsors_on_tournament_id"
    t.check_constraint "tier::text = ANY (ARRAY['diamond'::character varying, 'platinum'::character varying, 'gold'::character varying, 'silver'::character varying, 'community'::character varying]::text[])", name: "chk_sponsors_tier"
  end

  create_table "standings", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "legacy_id"
    t.integer "losses", default: 0, null: false
    t.integer "points_against", default: 0, null: false
    t.integer "points_for", default: 0, null: false
    t.bigint "team_id", null: false
    t.bigint "tournament_id", null: false
    t.datetime "updated_at", null: false
    t.integer "wins", default: 0, null: false
    t.integer "division_rank"
    t.index ["legacy_id"], name: "index_standings_on_legacy_id", unique: true, where: "(legacy_id IS NOT NULL)"
    t.index ["team_id"], name: "index_standings_on_team_id"
    t.index ["tournament_id", "division_rank"], name: "index_standings_on_tournament_division_rank"
    t.index ["tournament_id", "team_id"], name: "index_standings_on_tournament_id_and_team_id", unique: true
    t.index ["tournament_id", "wins", "losses"], name: "index_standings_on_tournament_id_and_wins_and_losses"
    t.index ["tournament_id"], name: "index_standings_on_tournament_id"
  end

  create_table "team_class_memberships", force: :cascade do |t|
    t.bigint "team_id", null: false
    t.bigint "class_cohort_id", null: false
    t.string "source", default: "auto", null: false
    t.text "notes"
    t.integer "position", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["class_cohort_id", "team_id"], name: "idx_team_class_memberships_cohort_team"
    t.index ["class_cohort_id"], name: "index_team_class_memberships_on_class_cohort_id"
    t.index ["team_id", "class_cohort_id"], name: "idx_team_class_memberships_unique", unique: true
    t.index ["team_id"], name: "index_team_class_memberships_on_team_id"
  end

  create_table "teams", force: :cascade do |t|
    t.string "class_year_label", null: false
    t.datetime "created_at", null: false
    t.string "display_name", null: false
    t.string "division"
    t.string "legacy_id"
    t.bigint "tournament_id", null: false
    t.datetime "updated_at", null: false
    t.bigint "division_id"
    t.string "external_team_id"
    t.string "source_status"
    t.string "source_display_name"
    t.string "source_class_year_label"
    t.boolean "mapping_conflict", default: false, null: false
    t.string "mapping_conflict_reason"
    t.string "source_revision"
    t.index ["division_id"], name: "index_teams_on_division_id"
    t.index ["external_team_id"], name: "index_teams_on_external_team_id", unique: true, where: "(external_team_id IS NOT NULL)"
    t.index ["legacy_id"], name: "index_teams_on_legacy_id", unique: true, where: "(legacy_id IS NOT NULL)"
    t.index ["tournament_id", "display_name"], name: "index_teams_on_tournament_and_display_name", unique: true
    t.index ["tournament_id", "display_name"], name: "index_teams_on_tournament_and_display_name_unlinked", unique: true, where: "(external_team_id IS NULL)"
    t.index ["tournament_id", "division"], name: "index_teams_on_tournament_id_and_division"
    t.index ["tournament_id"], name: "index_teams_on_tournament_id"
    t.check_constraint "external_team_id IS NULL OR btrim(external_team_id::text) <> ''::text", name: "chk_teams_external_team_id_not_blank"
    t.check_constraint "source_status IS NULL OR (source_status::text = ANY (ARRAY['active'::character varying, 'withdrawn'::character varying]::text[]))", name: "chk_teams_source_status"
  end

  create_table "tournament_alerts", force: :cascade do |t|
    t.bigint "tournament_id"
    t.string "severity", default: "warning", null: false
    t.string "title", null: false
    t.text "message", null: false
    t.boolean "active", default: true, null: false
    t.datetime "starts_at"
    t.datetime "expires_at"
    t.bigint "created_by_id"
    t.bigint "updated_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["active", "starts_at", "expires_at"], name: "index_tournament_alerts_on_active_window"
    t.index ["created_by_id"], name: "index_tournament_alerts_on_created_by_id"
    t.index ["tournament_id", "active"], name: "index_tournament_alerts_on_tournament_and_active"
    t.index ["tournament_id"], name: "index_tournament_alerts_on_tournament_id"
    t.index ["updated_by_id"], name: "index_tournament_alerts_on_updated_by_id"
    t.check_constraint "severity::text = ANY (ARRAY['info'::character varying, 'warning'::character varying, 'urgent'::character varying]::text[])", name: "chk_tournament_alerts_severity"
  end

  create_table "tournament_champion_credits", force: :cascade do |t|
    t.bigint "tournament_champion_id", null: false
    t.bigint "class_cohort_id", null: false
    t.string "credit_type", default: "champion", null: false
    t.string "source", default: "auto", null: false
    t.integer "position", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["class_cohort_id", "tournament_champion_id"], name: "idx_champion_credits_cohort_champion"
    t.index ["class_cohort_id"], name: "index_tournament_champion_credits_on_class_cohort_id"
    t.index ["tournament_champion_id", "class_cohort_id"], name: "idx_champion_credits_unique", unique: true
    t.index ["tournament_champion_id"], name: "index_tournament_champion_credits_on_tournament_champion_id"
  end

  create_table "tournament_champions", force: :cascade do |t|
    t.bigint "tournament_id"
    t.integer "year", null: false
    t.string "edition_label", default: "", null: false
    t.string "slug", null: false
    t.string "champion_label", default: "", null: false
    t.string "champion_key", default: "", null: false
    t.string "runner_up_label"
    t.string "runner_up_key"
    t.string "score"
    t.string "bracket", default: "overall", null: false
    t.boolean "primary", default: true, null: false
    t.string "status", default: "completed", null: false
    t.string "source", default: "", null: false
    t.text "notes"
    t.integer "position", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "mvp_name"
    t.string "mvp_note"
    t.string "source_url"
    t.bigint "recap_article_id"
    t.bigint "highlight_video_id"
    t.jsonb "mvp_entries_json", default: [], null: false
    t.index ["bracket", "year"], name: "index_tournament_champions_on_bracket_and_year"
    t.index ["champion_key"], name: "index_tournament_champions_on_champion_key"
    t.index ["highlight_video_id"], name: "index_tournament_champions_on_highlight_video_id"
    t.index ["recap_article_id"], name: "index_tournament_champions_on_recap_article_id"
    t.index ["slug"], name: "index_tournament_champions_on_slug", unique: true
    t.index ["tournament_id"], name: "index_tournament_champions_on_tournament_id"
    t.index ["year", "position"], name: "index_tournament_champions_on_year_and_position"
    t.check_constraint "jsonb_typeof(mvp_entries_json) = 'array'::text", name: "chk_tournament_champions_mvp_entries_json_array"
  end

  create_table "tournament_hafapass_bindings", force: :cascade do |t|
    t.bigint "tournament_id", null: false
    t.string "external_event_id", null: false
    t.boolean "sync_enabled", default: false, null: false
    t.datetime "outage_masked_at"
    t.datetime "archived_at"
    t.text "snapshot_ciphertext"
    t.string "snapshot_revision"
    t.datetime "snapshot_fetched_at"
    t.text "candidate_snapshot_ciphertext"
    t.string "candidate_snapshot_revision"
    t.datetime "candidate_snapshot_fetched_at"
    t.datetime "refresh_lease_until"
    t.string "refresh_lease_token"
    t.datetime "last_attempt_at"
    t.datetime "last_succeeded_at"
    t.datetime "last_failure_at"
    t.string "last_failure_code"
    t.string "last_failure_message"
    t.integer "consecutive_failure_count", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["external_event_id"], name: "index_tournament_hafapass_bindings_on_external_event_id", unique: true
    t.index ["tournament_id"], name: "index_tournament_hafapass_bindings_on_tournament_id", unique: true
    t.check_constraint "btrim(external_event_id::text) <> ''::text", name: "chk_tournament_hafapass_bindings_external_event_id_not_blank"
    t.check_constraint "consecutive_failure_count >= 0", name: "chk_tournament_hafapass_bindings_failure_count_non_negative"
  end

  create_table "tournament_updates", force: :cascade do |t|
    t.bigint "tournament_id", null: false
    t.string "title", null: false
    t.text "body", null: false
    t.date "target_date"
    t.string "status", default: "draft", null: false
    t.datetime "published_at"
    t.datetime "expires_at"
    t.boolean "pinned", default: false, null: false
    t.bigint "author_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["author_id"], name: "index_tournament_updates_on_author_id"
    t.index ["tournament_id", "status", "published_at"], name: "idx_on_tournament_id_status_published_at_d5a5f5b9b7"
    t.index ["tournament_id", "target_date"], name: "index_tournament_updates_on_tournament_id_and_target_date"
  end

  create_table "tournaments", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.date "end_date", null: false
    t.string "legacy_id"
    t.string "name", null: false
    t.date "start_date", null: false
    t.string "status", default: "upcoming", null: false
    t.datetime "updated_at", null: false
    t.integer "year", null: false
    t.datetime "schedule_published_at"
    t.integer "schedule_revision", default: 0, null: false
    t.jsonb "info_guide_json", default: {}, null: false
    t.boolean "enable_player_stats", default: false, null: false
    t.string "host_class_label"
    t.bigint "host_class_cohort_id"
    t.integer "edition_number"
    t.string "theme"
    t.string "roster_publication_policy", default: "private", null: false
    t.index ["host_class_cohort_id"], name: "index_tournaments_on_host_class_cohort_id"
    t.index ["legacy_id"], name: "index_tournaments_on_legacy_id", unique: true, where: "(legacy_id IS NOT NULL)"
    t.index ["year", "name"], name: "index_tournaments_on_year_and_name", unique: true
    t.index ["year", "status"], name: "index_tournaments_on_year_and_status"
    t.check_constraint "roster_publication_policy::text = ANY (ARRAY['private'::character varying, 'legacy_public'::character varying]::text[])", name: "chk_tournaments_roster_publication_policy"
  end

  create_table "users", force: :cascade do |t|
    t.boolean "active", default: true, null: false
    t.string "clerk_id"
    t.datetime "created_at", null: false
    t.string "email", null: false
    t.string "first_name"
    t.string "last_name"
    t.string "legacy_id"
    t.string "role", default: "staff", null: false
    t.datetime "updated_at", null: false
    t.boolean "super_admin", default: false, null: false
    t.index "lower((email)::text)", name: "index_users_on_lower_email", unique: true
    t.index ["clerk_id"], name: "index_users_on_clerk_id", unique: true, where: "(clerk_id IS NOT NULL)"
    t.index ["legacy_id"], name: "index_users_on_legacy_id", unique: true, where: "(legacy_id IS NOT NULL)"
    t.index ["super_admin"], name: "index_users_on_super_admin"
  end

  add_foreign_key "article_links", "games", on_delete: :nullify
  add_foreign_key "article_links", "tournaments", on_delete: :cascade
  add_foreign_key "budget_lines", "host_campaigns", on_delete: :restrict
  add_foreign_key "campaign_events", "host_campaigns", on_delete: :restrict
  add_foreign_key "campaign_invitations", "host_campaigns", on_delete: :restrict
  add_foreign_key "campaign_invitations", "users", column: "accepted_by_user_id", on_delete: :restrict
  add_foreign_key "campaign_invitations", "users", column: "invited_by_id", on_delete: :restrict
  add_foreign_key "campaign_memberships", "host_campaigns", on_delete: :restrict
  add_foreign_key "campaign_memberships", "users", column: "invited_by_id", on_delete: :restrict
  add_foreign_key "campaign_memberships", "users", on_delete: :restrict
  add_foreign_key "campaign_posts", "host_campaigns", on_delete: :restrict
  add_foreign_key "campaign_posts", "users", column: "author_id", on_delete: :restrict
  add_foreign_key "content_ingest_items", "tournaments", on_delete: :cascade
  add_foreign_key "divisions", "tournaments", on_delete: :cascade
  add_foreign_key "finance_audit_events", "host_campaigns", on_delete: :restrict
  add_foreign_key "finance_audit_events", "users", column: "actor_id", on_delete: :restrict
  add_foreign_key "game_day_notes", "tournaments", on_delete: :cascade
  add_foreign_key "games", "divisions", on_delete: :nullify
  add_foreign_key "games", "games", column: "next_game_id", on_delete: :nullify
  add_foreign_key "games", "teams", column: "away_team_id"
  add_foreign_key "games", "teams", column: "home_team_id"
  add_foreign_key "games", "teams", column: "official_winner_team_id", on_delete: :nullify
  add_foreign_key "games", "tournaments", on_delete: :cascade
  add_foreign_key "games", "users", column: "box_score_updated_by_id", on_delete: :nullify
  add_foreign_key "games", "users", column: "score_updated_by_id", on_delete: :nullify
  add_foreign_key "host_campaigns", "class_cohorts", on_delete: :restrict
  add_foreign_key "host_campaigns", "tournaments", on_delete: :restrict
  add_foreign_key "ledger_entries", "budget_lines", on_delete: :restrict
  add_foreign_key "ledger_entries", "campaign_events", on_delete: :restrict
  add_foreign_key "ledger_entries", "host_campaigns", on_delete: :restrict
  add_foreign_key "ledger_entries", "pledges", on_delete: :restrict
  add_foreign_key "ledger_entries", "sponsors", on_delete: :restrict
  add_foreign_key "ledger_entries", "users", column: "paid_by_user_id", on_delete: :restrict
  add_foreign_key "ledger_entries", "users", column: "recorded_by_id", on_delete: :restrict
  add_foreign_key "ledger_entries", "users", column: "reimbursement_approved_by_id", on_delete: :restrict
  add_foreign_key "ledger_entries", "users", column: "voided_by_id", on_delete: :restrict
  add_foreign_key "media_assets", "games", on_delete: :nullify
  add_foreign_key "media_assets", "tournaments", on_delete: :cascade
  add_foreign_key "pending_receipt_uploads", "host_campaigns", on_delete: :restrict
  add_foreign_key "pending_receipt_uploads", "users", column: "uploaded_by_id", on_delete: :restrict
  add_foreign_key "permission_grants", "users"
  add_foreign_key "permission_grants", "users", column: "granted_by_id"
  add_foreign_key "player_game_stats", "games", on_delete: :cascade
  add_foreign_key "player_game_stats", "roster_entries", on_delete: :restrict
  add_foreign_key "player_game_stats", "teams", on_delete: :cascade
  add_foreign_key "pledges", "host_campaigns", on_delete: :restrict
  add_foreign_key "pledges", "sponsors", on_delete: :restrict
  add_foreign_key "pledges", "users", column: "recorded_by_id", on_delete: :restrict
  add_foreign_key "prediction_polls", "games", on_delete: :cascade
  add_foreign_key "prediction_polls", "tournaments", on_delete: :cascade
  add_foreign_key "prediction_votes", "prediction_polls", on_delete: :cascade
  add_foreign_key "prediction_votes", "teams", on_delete: :cascade
  add_foreign_key "roster_entries", "teams", on_delete: :cascade
  add_foreign_key "roster_entries", "users", column: "published_by_id", on_delete: :nullify
  add_foreign_key "score_correction_requests", "games", on_delete: :cascade
  add_foreign_key "score_correction_requests", "teams", column: "proposed_official_winner_team_id", on_delete: :nullify
  add_foreign_key "score_correction_requests", "tournaments", on_delete: :cascade
  add_foreign_key "score_correction_requests", "users", column: "requested_by_id"
  add_foreign_key "score_correction_requests", "users", column: "resolved_by_id"
  add_foreign_key "score_mutations", "games", on_delete: :cascade
  add_foreign_key "score_mutations", "users", column: "actor_id"
  add_foreign_key "site_publications", "host_campaigns"
  add_foreign_key "site_publications", "site_publications", column: "restored_from_id"
  add_foreign_key "site_publications", "tournaments"
  add_foreign_key "site_publications", "users", column: "published_by_id", on_delete: :nullify
  add_foreign_key "sponsors", "tournaments", on_delete: :cascade
  add_foreign_key "standings", "teams", on_delete: :cascade
  add_foreign_key "standings", "tournaments", on_delete: :cascade
  add_foreign_key "team_class_memberships", "class_cohorts", on_delete: :cascade
  add_foreign_key "team_class_memberships", "teams", on_delete: :cascade
  add_foreign_key "teams", "divisions", on_delete: :nullify
  add_foreign_key "teams", "tournaments", on_delete: :cascade
  add_foreign_key "tournament_alerts", "tournaments", on_delete: :cascade
  add_foreign_key "tournament_alerts", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "tournament_alerts", "users", column: "updated_by_id", on_delete: :nullify
  add_foreign_key "tournament_champion_credits", "class_cohorts", on_delete: :cascade
  add_foreign_key "tournament_champion_credits", "tournament_champions", on_delete: :cascade
  add_foreign_key "tournament_champions", "article_links", column: "recap_article_id", on_delete: :nullify
  add_foreign_key "tournament_champions", "media_assets", column: "highlight_video_id", on_delete: :nullify
  add_foreign_key "tournament_champions", "tournaments", on_delete: :nullify
  add_foreign_key "tournament_hafapass_bindings", "tournaments", on_delete: :restrict
  add_foreign_key "tournament_updates", "tournaments", on_delete: :cascade
  add_foreign_key "tournament_updates", "users", column: "author_id", on_delete: :nullify
  add_foreign_key "tournaments", "class_cohorts", column: "host_class_cohort_id", on_delete: :nullify
end
