# frozen_string_literal: true

require "test_helper"

class RackAttackTest < ActionDispatch::IntegrationTest
  setup do
    @previous_enabled = Rack::Attack.enabled
    Rack::Attack.enabled = true
    Rack::Attack.reset!
  end

  teardown do
    Rack::Attack.reset!
    Rack::Attack.enabled = @previous_enabled
  end

  test "throttles prediction vote floods with 429, Retry-After header, and JSON body" do
    vote_path = "/api/v1/public/prediction-polls/999999/vote"
    headers = { "REMOTE_ADDR" => "203.0.113.42" }

    15.times do |i|
      post vote_path, params: { voterToken: "voter-#{i}" }, headers: headers
      assert_not_equal 429, response.status, "Request #{i + 1} should not be throttled"
    end

    post vote_path, params: { voterToken: "voter-overflow" }, headers: headers

    assert_equal 429, response.status
    assert response.headers["Retry-After"].to_i.positive?, "Expected positive Retry-After header"
    body = JSON.parse(response.body)
    assert_equal "Rate limit exceeded", body["error"]
    assert_equal response.headers["Retry-After"].to_i, body["retryAfter"]
  end

  test "throttles prediction vote floods on .json format suffix too" do
    vote_path = "/api/v1/public/prediction-polls/999997/vote.json"
    headers = { "REMOTE_ADDR" => "203.0.113.44" }

    15.times do |i|
      post vote_path, params: { voterToken: "voter-json-#{i}" }, headers: headers
      assert_not_equal 429, response.status, "Request #{i + 1} should not be throttled"
    end

    post vote_path, params: { voterToken: "voter-json-overflow" }, headers: headers

    assert_equal 429, response.status
    assert response.headers["Retry-After"].to_i.positive?
  end

  test "safelists /health even after an IP is throttled" do
    vote_path = "/api/v1/public/prediction-polls/999998/vote"
    headers = { "REMOTE_ADDR" => "203.0.113.43" }

    16.times do |i|
      post vote_path, params: { voterToken: "voter-#{i}" }, headers: headers
    end
    assert_equal 429, response.status

    get "/health", headers: headers
    assert_equal 200, response.status
    assert_equal "ok", response.body
  end
end
