/**
 * BPM - Escrime - Error Logging Utility
 * Centralized error tracking and logging
 * Licensed under GPL-3.0
 */

import { logger, LogCategory, toError } from '../services/logger';

export interface ErrorLogEntry {
  id: string;
  timestamp: Date;
  level: 'error' | 'warn' | 'info';
  message: string;
  stack?: string;
  component?: string;
  context?: Record<string, unknown>;
  userAgent?: string;
  url?: string;
}

const STORAGE_KEY = 'bellepoule-error-logs';
const MAX_LOGS = 100;

/**
 * Generate unique ID for log entry
 */
function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

/**
 * Get all error logs from localStorage
 */
export function getErrorLogs(): ErrorLogEntry[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const logs = JSON.parse(stored);
      return logs.map((log: ErrorLogEntry) => ({
        ...log,
        timestamp: new Date(log.timestamp),
      }));
    }
  } catch (error) {
    logger.error(LogCategory.SYSTEM, 'Failed to load error logs', toError(error));
  }
  return [];
}

/**
 * Save error logs to localStorage
 */
function saveErrorLogs(logs: ErrorLogEntry[]): void {
  try {
    // Keep only last MAX_LOGS entries
    const trimmed = logs.slice(-MAX_LOGS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch (error) {
    logger.error(LogCategory.SYSTEM, 'Failed to save error logs', toError(error));
  }
}

/**
 * Log an error
 */
export function logError(
  error: Error | string,
  component?: string,
  context?: Record<string, unknown>
): void {
  const entry: ErrorLogEntry = {
    id: generateId(),
    timestamp: new Date(),
    level: 'error',
    message: typeof error === 'string' ? error : error.message,
    stack: typeof error === 'string' ? undefined : error.stack,
    component,
    context,
    userAgent: navigator.userAgent,
    url: window.location.href,
  };

  const logs = getErrorLogs();
  logs.push(entry);
  saveErrorLogs(logs);

  // Also log to console in development
  if (process.env.NODE_ENV === 'development') {
    logger.error(LogCategory.SYSTEM, '[ErrorLogger]', undefined, entry);
  }
}

/**
 * Log a warning
 */
export function logWarning(
  message: string,
  component?: string,
  context?: Record<string, unknown>
): void {
  const entry: ErrorLogEntry = {
    id: generateId(),
    timestamp: new Date(),
    level: 'warn',
    message,
    component,
    context,
    userAgent: navigator.userAgent,
    url: window.location.href,
  };

  const logs = getErrorLogs();
  logs.push(entry);
  saveErrorLogs(logs);

  if (process.env.NODE_ENV === 'development') {
    logger.warn(LogCategory.SYSTEM, '[ErrorLogger]', entry);
  }
}

/**
 * Log info
 */
export function logInfo(
  message: string,
  component?: string,
  context?: Record<string, unknown>
): void {
  const entry: ErrorLogEntry = {
    id: generateId(),
    timestamp: new Date(),
    level: 'info',
    message,
    component,
    context,
    userAgent: navigator.userAgent,
    url: window.location.href,
  };

  const logs = getErrorLogs();
  logs.push(entry);
  saveErrorLogs(logs);
}

/**
 * Clear all error logs
 */
export function clearErrorLogs(): void {
  localStorage.removeItem(STORAGE_KEY);
}

/**
 * Export logs as JSON
 */
export function exportLogs(): string {
  return JSON.stringify(getErrorLogs(), null, 2);
}

/**
 * Log component lifecycle errors
 */
export function logComponentError(
  component: string,
  phase: 'mount' | 'update' | 'render' | 'unmount',
  error: Error
): void {
  logError(error, component, {
    phase,
    type: 'component-error',
  });
}
