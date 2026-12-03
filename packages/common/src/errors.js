// Typed errors. The error handler turns them into the response format in docs/API_SPEC.md.

export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Request validation failed', details) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class UnauthenticatedError extends AppError {
  constructor(message = 'Authentication required') {
    super(401, 'UNAUTHENTICATED', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have access to this resource') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource already exists') {
    super(409, 'CONFLICT', message);
  }
}

/** A business rule was violated. `reason` is a machine-readable code, e.g. KYC_NOT_VERIFIED. */
export class BusinessRuleError extends AppError {
  constructor(reason, message, details) {
    super(422, 'BUSINESS_RULE_VIOLATION', message, details);
    this.reason = reason;
  }
}

export class UpstreamError extends AppError {
  constructor(message = 'A dependent service failed', status = 502) {
    super(status, status === 503 ? 'SERVICE_UNAVAILABLE' : 'UPSTREAM_ERROR', message);
  }
}
