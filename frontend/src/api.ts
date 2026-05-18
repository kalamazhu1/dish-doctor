import type { CreateSessionResponse, Diagnosis, Drill, DrillEvaluation, RuleSummary, SessionSummary } from './types';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
    ...options,
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(detail || `Request failed with status ${response.status}`);
  }

  return response.json() as Promise<T>;
}

export function fetchRules(): Promise<RuleSummary[]> {
  return request<RuleSummary[]>('/api/rules');
}

export function fetchDrills(): Promise<Drill[]> {
  return request<Drill[]>('/api/drills');
}

export function createSession(cookName: string): Promise<CreateSessionResponse> {
  return request<CreateSessionResponse>('/api/sessions', {
    method: 'POST',
    body: JSON.stringify({ cook_name: cookName }),
  });
}

export function diagnose(issue: string, dishStyle: string): Promise<Diagnosis> {
  return request<Diagnosis>('/api/diagnose', {
    method: 'POST',
    body: JSON.stringify({ issue, dish_style: dishStyle }),
  });
}

export function evaluateDrillAnswer(drillId: string, answer: string): Promise<DrillEvaluation> {
  return request<DrillEvaluation>(`/api/drills/${drillId}/evaluate`, {
    method: 'POST',
    body: JSON.stringify({ answer }),
  });
}

export function diagnoseSession(
  sessionId: string,
  issue: string,
  dishStyle: string,
): Promise<Diagnosis> {
  return request<Diagnosis>(`/api/sessions/${sessionId}/diagnose`, {
    method: 'POST',
    body: JSON.stringify({ issue, dish_style: dishStyle }),
  });
}

export function recordMessage(
  sessionId: string,
  role: 'user' | 'assistant' | 'system',
  content: string,
): Promise<unknown> {
  return request(`/api/sessions/${sessionId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ role, content }),
  });
}

export function endSession(sessionId: string): Promise<SessionSummary> {
  return request<SessionSummary>(`/api/sessions/${sessionId}/end`, {
    method: 'POST',
  });
}

export function fetchSessions(): Promise<SessionSummary[]> {
  return request<SessionSummary[]>('/api/sessions');
}
