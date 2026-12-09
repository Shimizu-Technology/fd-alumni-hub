# frozen_string_literal: true

module SentryConfig
  SENSITIVE_HEADER_PATTERN = /\A(authorization|cookie|set-cookie|x-api-key|x-auth-token|proxy-authorization)\z|token|secret/i
  SENSITIVE_QUERY_PARAM_PATTERN = /\A(token|access_token|auth|authorization|secret|password|api_key|key|jwt)\z/i
  FILTERED_VALUE = "[Filtered]"

  module_function

  def configure!(env: ENV)
    dsn = env["SENTRY_DSN"].to_s.strip
    return false if dsn.empty?

    Sentry.init do |config|
      config.dsn = dsn
      config.environment = env.fetch("SENTRY_ENVIRONMENT", Rails.env)
      config.enabled_environments = env
        .fetch("SENTRY_ENABLED_ENVIRONMENTS", "production,staging")
        .split(",")
        .map(&:strip)
        .reject(&:empty?)
      config.send_default_pii = false
      config.traces_sample_rate = env.fetch("SENTRY_TRACES_SAMPLE_RATE", "0.1").to_f
      config.breadcrumbs_logger = [ :active_support_logger, :http_logger ]
      config.excluded_exceptions += %w[
        ActionController::BadRequest
        ActionController::RoutingError
        ActiveRecord::RecordNotFound
      ]
      config.before_send = lambda do |event, _hint|
        scrub_event(event)
      end
      config.before_send_transaction = lambda do |event, _hint|
        scrub_event(event)
      end
    end

    true
  end

  def scrub_event(event)
    return event if event.nil?

    request = event.respond_to?(:request) ? event.request : event[:request]
    return event if request.nil?

    headers = request.respond_to?(:headers) ? request.headers : request[:headers]
    if headers.is_a?(Hash)
      headers.each_key do |key|
        headers[key] = FILTERED_VALUE if SENSITIVE_HEADER_PATTERN.match?(key.to_s)
      end
    end

    if request.respond_to?(:cookies=) && request.respond_to?(:cookies) && request.cookies.present?
      request.cookies = FILTERED_VALUE
    elsif request.is_a?(Hash) && request[:cookies].present?
      request[:cookies] = FILTERED_VALUE
    end

    query_string = request.respond_to?(:query_string) ? request.query_string : request[:query_string]
    if query_string.is_a?(String) && !query_string.empty?
      scrubbed_query = scrub_query_string(query_string)
      if request.respond_to?(:query_string=)
        request.query_string = scrubbed_query
      elsif request.is_a?(Hash)
        request[:query_string] = scrubbed_query
      end
    end

    event
  end

  def scrub_query_string(query_string)
    query_string.split("&").map do |pair|
      key, value = pair.split("=", 2)
      if SENSITIVE_QUERY_PARAM_PATTERN.match?(key.to_s) && !value.nil?
        "#{key}=#{FILTERED_VALUE}"
      else
        pair
      end
    end.join("&")
  end
end

SentryConfig.configure!
