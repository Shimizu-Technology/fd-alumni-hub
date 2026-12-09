# frozen_string_literal: true

require "test_helper"

class SentryInitializerTest < ActiveSupport::TestCase
  test "configure! is a strict no-op when SENTRY_DSN is blank" do
    init_called = false
    original_init = Sentry.method(:init)

    Sentry.define_singleton_method(:init) do |*_args, **_kwargs, &_block|
      init_called = true
    end

    assert_equal false, SentryConfig.configure!(env: {})
    assert_equal false, SentryConfig.configure!(env: { "SENTRY_DSN" => "   " })
    assert_not init_called
  ensure
    Sentry.define_singleton_method(:init, original_init)
  end

  test "configure! passes safe defaults when SENTRY_DSN is present" do
    captured_config = Struct.new(
      :dsn, :environment, :enabled_environments, :send_default_pii,
      :traces_sample_rate, :breadcrumbs_logger, :excluded_exceptions, :before_send, :before_send_transaction
    ).new(nil, nil, nil, nil, nil, nil, [], nil, nil)

    original_init = Sentry.method(:init)
    Sentry.define_singleton_method(:init) do |&block|
      block.call(captured_config)
    end

    result = SentryConfig.configure!(env: {
      "SENTRY_DSN" => "https://public@example.ingest.sentry.io/123",
      "SENTRY_ENVIRONMENT" => "staging",
      "SENTRY_ENABLED_ENVIRONMENTS" => "production, staging",
      "SENTRY_TRACES_SAMPLE_RATE" => "0.25"
    })

    assert_equal true, result
    assert_equal "https://public@example.ingest.sentry.io/123", captured_config.dsn
    assert_equal "staging", captured_config.environment
    assert_equal %w[production staging], captured_config.enabled_environments
    assert_equal false, captured_config.send_default_pii
    assert_in_delta 0.25, captured_config.traces_sample_rate
    assert_equal [ :active_support_logger, :http_logger ], captured_config.breadcrumbs_logger
    assert_includes captured_config.excluded_exceptions, "ActionController::BadRequest"
    assert_includes captured_config.excluded_exceptions, "ActionController::RoutingError"
    assert_includes captured_config.excluded_exceptions, "ActiveRecord::RecordNotFound"
    assert_respond_to captured_config.before_send, :call
    assert_respond_to captured_config.before_send_transaction, :call
  ensure
    Sentry.define_singleton_method(:init, original_init)
  end

  test "scrub_event redacts sensitive headers, cookies, and query params" do
    event = {
      request: {
        headers: {
          "Authorization" => "Bearer secret-jwt",
          "Cookie" => "session=abc123",
          "X-Auth-Token" => "tok_live_999",
          "User-Agent" => "TestAgent/1.0"
        },
        cookies: { "session" => "abc123" },
        query_string: "year=2026&token=supersecret&tab=scores&api_key=xyz"
      }
    }

    scrubbed = SentryConfig.scrub_event(event)

    assert_equal "[Filtered]", scrubbed[:request][:headers]["Authorization"]
    assert_equal "[Filtered]", scrubbed[:request][:headers]["Cookie"]
    assert_equal "[Filtered]", scrubbed[:request][:headers]["X-Auth-Token"]
    assert_equal "TestAgent/1.0", scrubbed[:request][:headers]["User-Agent"]
    assert_equal "[Filtered]", scrubbed[:request][:cookies]
    assert_equal "year=2026&token=[Filtered]&tab=scores&api_key=[Filtered]", scrubbed[:request][:query_string]
  end
end
