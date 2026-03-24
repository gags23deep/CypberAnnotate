# =============================================================================
# Encryption at Rest Configuration — PRD Section 10.5
#
# In Transit:  TLS 1.3 (minimum TLS 1.2 fallback)
# At Rest:     AES-256 (database, S3, backups)
# Key Mgmt:    AWS KMS with customer-managed keys
# =============================================================================

# ── KMS Key for CyberAnnotate data encryption ───────────────────────────────

resource "aws_kms_key" "cyberannotate" {
  description             = "CyberAnnotate data encryption key"
  deletion_window_in_days = 30
  enable_key_rotation     = true # Automatic annual key rotation

  tags = {
    Application = "CyberAnnotate"
    Compliance  = "FERPA,GDPR"
    Environment = var.environment
  }
}

resource "aws_kms_alias" "cyberannotate" {
  name          = "alias/cyberannotate-${var.environment}"
  target_key_id = aws_kms_key.cyberannotate.key_id
}

# ── RDS PostgreSQL 16 — AES-256 encryption at rest ──────────────────────────

resource "aws_db_instance" "cyberannotate" {
  identifier     = "cyberannotate-${var.environment}"
  engine         = "postgres"
  engine_version = "16"
  instance_class = "db.r6g.xlarge"

  # AES-256 encryption at rest (PRD 10.5)
  storage_encrypted = true
  kms_key_id        = aws_kms_key.cyberannotate.arn

  # TLS in transit
  parameter_group_name = aws_db_parameter_group.cyberannotate.name

  # Multi-AZ for high availability (PRD 14.4)
  multi_az = true

  # Backup retention 30 days (PRD 16.1)
  backup_retention_period = 30

  # Performance Insights encrypted
  performance_insights_enabled    = true
  performance_insights_kms_key_id = aws_kms_key.cyberannotate.arn

  tags = {
    Application = "CyberAnnotate"
    Compliance  = "FERPA,GDPR"
  }
}

# Enforce TLS connections to PostgreSQL
resource "aws_db_parameter_group" "cyberannotate" {
  name   = "cyberannotate-${var.environment}"
  family = "postgres16"

  parameter {
    name  = "rds.force_ssl"
    value = "1"
  }

  # Minimum TLS 1.2 (PRD 10.5)
  parameter {
    name  = "ssl_min_protocol_version"
    value = "TLSv1.2"
  }
}

# ── S3 — AES-256 encryption at rest ─────────────────────────────────────────

resource "aws_s3_bucket" "documents" {
  bucket = "cyberannotate-documents-${var.environment}"

  tags = {
    Application = "CyberAnnotate"
    Compliance  = "FERPA,GDPR"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "documents" {
  bucket = aws_s3_bucket.documents.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.cyberannotate.arn
    }
    bucket_key_enabled = true
  }
}

# Block all public access (PRD 10.6)
resource "aws_s3_bucket_public_access_block" "documents" {
  bucket = aws_s3_bucket.documents.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Enforce TLS in transit for S3
resource "aws_s3_bucket_policy" "documents_tls" {
  bucket = aws_s3_bucket.documents.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "EnforceTLS"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:*"
        Resource = [
          aws_s3_bucket.documents.arn,
          "${aws_s3_bucket.documents.arn}/*",
        ]
        Condition = {
          Bool = {
            "aws:SecureTransport" = "false"
          }
        }
      }
    ]
  })
}

# S3 lifecycle policy — PRD 16.1
resource "aws_s3_bucket_lifecycle_configuration" "documents" {
  bucket = aws_s3_bucket.documents.id

  rule {
    id     = "archive-old-documents"
    status = "Enabled"

    transition {
      days          = 365
      storage_class = "STANDARD_IA"
    }

    transition {
      days          = 1825 # 5 years
      storage_class = "GLACIER"
    }
  }
}

# Media bucket (same encryption config)
resource "aws_s3_bucket" "media" {
  bucket = "cyberannotate-media-${var.environment}"

  tags = {
    Application = "CyberAnnotate"
    Compliance  = "FERPA,GDPR"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "media" {
  bucket = aws_s3_bucket.media.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.cyberannotate.arn
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_public_access_block" "media" {
  bucket = aws_s3_bucket.media.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# ── ElastiCache Redis 7 — encryption at rest + in transit ────────────────────

resource "aws_elasticache_replication_group" "cyberannotate" {
  replication_group_id = "cyberannotate-${var.environment}"
  description          = "CyberAnnotate Redis cache"
  engine               = "redis"
  engine_version       = "7.0"
  node_type            = "cache.r6g.large"

  # Encryption at rest (PRD 10.5)
  at_rest_encryption_enabled = true
  kms_key_id                 = aws_kms_key.cyberannotate.arn

  # Encryption in transit — TLS
  transit_encryption_enabled = true

  tags = {
    Application = "CyberAnnotate"
    Compliance  = "FERPA,GDPR"
  }
}

# ── CloudWatch Logs — encrypted audit logs (PRD 10.8) ────────────────────────

resource "aws_cloudwatch_log_group" "audit" {
  name              = "/cyberannotate/${var.environment}/audit"
  retention_in_days = 2557 # ~7 years (PRD 10.8: "7-year retention")
  kms_key_id        = aws_kms_key.cyberannotate.arn

  tags = {
    Application = "CyberAnnotate"
    Compliance  = "FERPA,GDPR"
    Purpose     = "AuditLogs"
  }
}

# ── Variables ────────────────────────────────────────────────────────────────

variable "environment" {
  type    = string
  default = "production"
}
