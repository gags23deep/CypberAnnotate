import { Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';

/**
 * Incident Response Logging.
 *
 * PRD Section 10.4.3:
 *  - Maintain an incident response plan
 *  - Notify UW without undue delay of any incident involving University Data
 *  - Cooperate with UW to: investigate, preserve evidence, contain, remediate, mitigate
 *  - If incident is CyberAnnotate's fault: provide notice and credit monitoring
 *  - Participate in "lessons learned" activities
 *
 * PRD Section 10.2:
 *  - Breach notification within 72 hours (DPA Incident Response provisions)
 *
 * This service logs security incidents to the audit trail and stdout
 * (for CloudWatch ingestion). In production, it would also integrate
 * with PagerDuty/Datadog for alerting.
 */

export enum IncidentSeverity {
  /** Platform down, data breach, active exploitation. */
  P1_CRITICAL = 'P1_CRITICAL',
  /** Degraded performance, potential data exposure. */
  P2_HIGH = 'P2_HIGH',
  /** Suspicious activity, failed auth attempts. */
  P3_MEDIUM = 'P3_MEDIUM',
  /** Informational security events. */
  P4_LOW = 'P4_LOW',
}

export enum IncidentType {
  DATA_BREACH = 'DATA_BREACH',
  UNAUTHORIZED_ACCESS = 'UNAUTHORIZED_ACCESS',
  AUTHENTICATION_FAILURE = 'AUTHENTICATION_FAILURE',
  RATE_LIMIT_EXCEEDED = 'RATE_LIMIT_EXCEEDED',
  INJECTION_ATTEMPT = 'INJECTION_ATTEMPT',
  FERPA_VIOLATION = 'FERPA_VIOLATION',
  SUSPICIOUS_ACTIVITY = 'SUSPICIOUS_ACTIVITY',
  SYSTEM_ERROR = 'SYSTEM_ERROR',
  DATA_EXPORT = 'DATA_EXPORT',
  CONFIGURATION_CHANGE = 'CONFIGURATION_CHANGE',
}

interface IncidentReport {
  type: IncidentType;
  severity: IncidentSeverity;
  description: string;
  userId?: string;
  ipAddress?: string;
  userAgent?: string;
  affectedResources?: string[];
  evidence?: Record<string, any>;
}

@Injectable()
export class IncidentService {
  private readonly logger = new Logger(IncidentService.name);

  constructor(private readonly auditService: AuditService) {}

  /**
   * Report a security incident.
   *
   * Logs to:
   *  1. Audit trail (database) — for long-term retention and UW audit requests
   *  2. Application log (stdout → CloudWatch) — for real-time alerting
   *  3. Structured JSON for Datadog/Sentry integration
   */
  async report(incident: IncidentReport): Promise<string> {
    const incidentId = `INC-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const logEntry = {
      incidentId,
      ...incident,
      reportedAt: new Date().toISOString(),
    };

    // 1. Log to audit trail
    await this.auditService.log({
      userId: incident.userId,
      action: `incident.${incident.type.toLowerCase()}`,
      resourceType: 'incident',
      ipAddress: incident.ipAddress,
      userAgent: incident.userAgent,
      metadata: {
        incidentId,
        severity: incident.severity,
        description: incident.description,
        affectedResources: incident.affectedResources,
        evidence: incident.evidence,
      },
    });

    // 2. Log to stdout for CloudWatch (structured JSON)
    if (incident.severity === IncidentSeverity.P1_CRITICAL) {
      this.logger.error(`[INCIDENT P1] ${JSON.stringify(logEntry)}`);
    } else if (incident.severity === IncidentSeverity.P2_HIGH) {
      this.logger.warn(`[INCIDENT P2] ${JSON.stringify(logEntry)}`);
    } else {
      this.logger.log(`[INCIDENT ${incident.severity}] ${JSON.stringify(logEntry)}`);
    }

    return incidentId;
  }

  /** Report repeated authentication failures (potential brute force). */
  async reportAuthFailure(ip: string, attempts: number, ua?: string) {
    const severity =
      attempts >= 10
        ? IncidentSeverity.P2_HIGH
        : attempts >= 5
          ? IncidentSeverity.P3_MEDIUM
          : IncidentSeverity.P4_LOW;

    return this.report({
      type: IncidentType.AUTHENTICATION_FAILURE,
      severity,
      description: `${attempts} failed authentication attempts from IP ${ip}`,
      ipAddress: ip,
      userAgent: ua,
      evidence: { attempts },
    });
  }

  /** Report a FERPA violation attempt. */
  async reportFerpaViolation(
    userId: string,
    action: string,
    targetResource: string,
    ip?: string,
  ) {
    return this.report({
      type: IncidentType.FERPA_VIOLATION,
      severity: IncidentSeverity.P2_HIGH,
      description: `FERPA violation: user ${userId} attempted ${action} on ${targetResource}`,
      userId,
      ipAddress: ip,
      affectedResources: [targetResource],
    });
  }

  /** Report rate limit exceeded (potential DoS). */
  async reportRateLimitExceeded(ip: string, endpoint: string) {
    return this.report({
      type: IncidentType.RATE_LIMIT_EXCEEDED,
      severity: IncidentSeverity.P3_MEDIUM,
      description: `Rate limit exceeded on ${endpoint} from IP ${ip}`,
      ipAddress: ip,
      evidence: { endpoint },
    });
  }

  /** Report a potential injection attempt (XSS, SQL injection). */
  async reportInjectionAttempt(
    userId: string | undefined,
    ip: string,
    payload: string,
    endpoint: string,
  ) {
    return this.report({
      type: IncidentType.INJECTION_ATTEMPT,
      severity: IncidentSeverity.P2_HIGH,
      description: `Potential injection attempt on ${endpoint}`,
      userId,
      ipAddress: ip,
      evidence: {
        endpoint,
        payloadLength: payload.length,
        // Do NOT log the full payload to avoid log injection
        payloadPreview: payload.slice(0, 100),
      },
    });
  }
}
