# frozen_string_literal: true

class Rack::Attack
  # Single-process Starter Puma uses an isolated in-memory cache store.
  self.cache.store = ActiveSupport::Cache::MemoryStore.new

  # Disabled by default in test so unrelated test suites never hit rate limits.
  # Dedicated throttle tests re-enable Rack::Attack with cache cleanup in ensure.
  self.enabled = !Rails.env.test?

  PREDICTION_VOTE_PATH = %r{\A/api/v1/public/prediction-polls/([^/.]+)/vote(?:\.[a-z0-9]+)?/*\z}i
  PUBLIC_WRITE_METHODS = %w[POST PUT PATCH DELETE].freeze

  safelist("allow-health-checks") do |req|
    req.path == "/health" || req.path == "/up"
  end

  if Rails.env.development?
    safelist("allow-localhost-in-development") do |req|
      req.ip == "127.0.0.1" || req.ip == "::1"
    end
  end

  # Per-IP + poll throttle: blocks ballot stuffing on one poll while staying safe for gym Wi-Fi / CGNAT.
  throttle("public/prediction-votes/ip+poll", limit: 15, period: 1.minute) do |req|
    path = req.path.to_s.squeeze("/")
    if req.post? && (match = PREDICTION_VOTE_PATH.match(path))
      "#{req.ip}:#{match[1]}"
    end
  end

  # Per-IP aggregate prediction vote throttle across all polls.
  throttle("public/prediction-votes/ip", limit: 30, period: 1.minute) do |req|
    path = req.path.to_s.squeeze("/")
    req.ip if req.post? && PREDICTION_VOTE_PATH.match?(path)
  end

  # Catch-all throttle for any public write endpoint under /api/v1/public/.
  throttle("public/writes/ip", limit: 60, period: 1.minute) do |req|
    path = req.path.to_s.squeeze("/").downcase
    req.ip if path.start_with?("/api/v1/public/") && PUBLIC_WRITE_METHODS.include?(req.request_method)
  end

  self.throttled_responder = lambda do |request|
    match_data = request.env["rack.attack.match_data"] || {}
    now = (match_data[:epoch_time] || Time.now.to_i).to_i
    period = (match_data[:period] || 60).to_i
    retry_after = [ period - (now % period), 1 ].max

    [
      429,
      {
        "Content-Type" => "application/json",
        "Retry-After" => retry_after.to_s
      },
      [ { error: "Rate limit exceeded", retryAfter: retry_after }.to_json ]
    ]
  end
end
