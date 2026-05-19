CREATE TABLE IF NOT EXISTS policies (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  name            VARCHAR(255)  NOT NULL,
  subject_type    ENUM('user', 'api_key', 'ip', 'global') NOT NULL,
  subject_value   VARCHAR(255)  DEFAULT NULL,
  resource_pattern VARCHAR(255) NOT NULL DEFAULT '*',
  limit_count     INT           NOT NULL,
  window_seconds  INT           NOT NULL,
  priority        INT           NOT NULL DEFAULT 0,
  is_active       TINYINT(1)    NOT NULL DEFAULT 1,
  current_version INT           NOT NULL DEFAULT 1,
  created_at      TIMESTAMP     DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_subject  (subject_type, subject_value),
  INDEX idx_active   (is_active)
);

CREATE TABLE IF NOT EXISTS policy_versions (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  policy_id   INT  NOT NULL,
  version     INT  NOT NULL,
  snapshot    JSON NOT NULL,
  created_by  VARCHAR(255) DEFAULT 'system',
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (policy_id) REFERENCES policies(id) ON DELETE CASCADE,
  UNIQUE KEY  uq_policy_version (policy_id, version)
);

-- Seed default policies
INSERT INTO policies (name, subject_type, subject_value, resource_pattern, limit_count, window_seconds, priority)
VALUES
  ('Global Default',     'global',  NULL,            '*',       1000, 60, 0),
  ('Premium API Key',    'api_key', 'premium-key-1', '*',      10000, 60, 10),
  ('Standard User',      'user',    NULL,            '/api/*',   200, 60, 5),
  ('IP Strict',          'ip',      NULL,            '*',         50, 60, 1);

-- Snapshot initial versions
INSERT INTO policy_versions (policy_id, version, snapshot)
SELECT id, 1, JSON_OBJECT(
  'name',             name,
  'subject_type',     subject_type,
  'subject_value',    subject_value,
  'resource_pattern', resource_pattern,
  'limit_count',      limit_count,
  'window_seconds',   window_seconds,
  'priority',         priority,
  'is_active',        is_active
) FROM policies;
