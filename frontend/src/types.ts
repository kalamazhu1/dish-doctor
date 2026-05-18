export type RuleSummary = {
  id: string;
  title: string;
  summary: string;
};

export type Drill = {
  id: string;
  title: string;
  question: string;
};

export type CreateSessionResponse = {
  session_id: string;
  room_name: string;
  participant_identity: string;
  livekit_url: string;
  token: string;
};

export type Diagnosis = {
  issue: {
    id: string;
    title: string;
    summary: string;
  };
  dish_style: string;
  diagnostic_questions: string[];
  primary_fix: {
    label: string;
    action: string;
    why: string;
  };
  alternate_fixes: Array<{
    label: string;
    action: string;
    why: string;
  }>;
  avoid: string[];
  theory: string;
  quiz: {
    question: string;
    expected_concepts: string[];
    answer: string;
  };
};

export type SessionSummary = {
  id: string;
  room_name: string;
  participant_identity: string;
  created_at: string;
  ended_at: string | null;
  summary: string | null;
};

export type DrillEvaluation = {
  drill_id: string;
  correct: boolean;
  label: string;
  feedback: string;
  matched_concepts: string[];
  distractor_concepts: string[];
  target_concepts: string[];
};

export type TranscriptLine = {
  id: string;
  speaker: string;
  role: 'user' | 'assistant';
  text: string;
};
