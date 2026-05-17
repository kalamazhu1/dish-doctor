import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Droplets,
  Flame,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  RefreshCcw,
  Soup,
  Sparkles,
  Stethoscope,
  Waves,
} from 'lucide-react';
import { ConnectionState, Room, RoomEvent, Track } from 'livekit-client';
import {
  createSession,
  diagnose,
  diagnoseSession,
  endSession,
  fetchRules,
  fetchSessions,
  recordMessage,
} from './api';
import type { CreateSessionResponse, Diagnosis, RuleSummary, SessionSummary, TranscriptLine } from './types';

const QUICK_ISSUES = [
  { id: 'too_salty', label: 'Too salty', icon: Droplets },
  { id: 'too_spicy', label: 'Too spicy', icon: Flame },
  { id: 'bland_or_flat', label: 'Bland', icon: Sparkles },
  { id: 'broken_emulsion', label: 'Sauce split', icon: Waves },
  { id: 'too_watery', label: 'Too watery', icon: Soup },
  { id: 'burnt_flavor', label: 'Burnt', icon: AlertTriangle },
];

function App() {
  const [rules, setRules] = useState<RuleSummary[]>([]);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [session, setSession] = useState<CreateSessionResponse | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [micEnabled, setMicEnabled] = useState(false);
  const [cookName, setCookName] = useState('Home Cook');
  const [dishStyle, setDishStyle] = useState('coconut curry');
  const [diagnosis, setDiagnosis] = useState<Diagnosis | null>(null);
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [status, setStatus] = useState('Ready');
  const [error, setError] = useState('');

  const roomRef = useRef<Room | null>(null);
  const audioRef = useRef<HTMLDivElement | null>(null);
  const seenSegments = useRef<Set<string>>(new Set());

  useEffect(() => {
    void Promise.all([fetchRules(), fetchSessions()])
      .then(([rulesResult, sessionsResult]) => {
        setRules(rulesResult);
        setSessions(sessionsResult);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load app data'));
  }, []);

  const activeRule = useMemo(() => {
    if (!diagnosis) {
      return null;
    }
    return rules.find((rule) => rule.id === diagnosis.issue.id) ?? null;
  }, [diagnosis, rules]);

  async function startVoiceSession() {
    setError('');
    setStatus('Creating room');

    try {
      const created = await createSession(cookName);
      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
      });

      room.on(RoomEvent.ConnectionStateChanged, (state) => {
        setConnectionState(state);
        setStatus(state);
      });

      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind !== Track.Kind.Audio) {
          return;
        }
        const element = track.attach();
        element.autoplay = true;
        audioRef.current?.appendChild(element);
      });

      room.on(RoomEvent.TrackUnsubscribed, (track) => {
        track.detach().forEach((element) => element.remove());
      });

      room.on(RoomEvent.TranscriptionReceived, (segments: any[], participant?: any) => {
        for (const segment of segments) {
          if (!segment.final || !segment.text) {
            continue;
          }
          const key = segment.id ?? `${participant?.identity ?? 'unknown'}-${segment.text}`;
          if (seenSegments.current.has(key)) {
            continue;
          }
          seenSegments.current.add(key);

          const role = participant?.identity === created.participant_identity ? 'user' : 'assistant';
          const line: TranscriptLine = {
            id: key,
            role,
            speaker: role === 'user' ? 'You' : 'Dish Doctor',
            text: segment.text,
          };
          setTranscript((current) => [...current, line]);
          void recordMessage(created.session_id, role, segment.text).catch(() => undefined);
        }
      });

      room.on(RoomEvent.Disconnected, () => {
        setConnectionState(ConnectionState.Disconnected);
        setMicEnabled(false);
        setStatus('Disconnected');
      });

      roomRef.current = room;
      setSession(created);
      await room.connect(created.livekit_url, created.token);
      await room.localParticipant.setMicrophoneEnabled(true);
      setMicEnabled(true);
      setStatus('Connected');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start voice session');
      setStatus('Ready');
    }
  }

  async function stopVoiceSession() {
    setError('');
    const currentSession = session;
    roomRef.current?.disconnect();
    roomRef.current = null;
    setSession(null);
    setMicEnabled(false);
    setConnectionState(ConnectionState.Disconnected);
    setStatus('Disconnected');

    if (currentSession) {
      try {
        await endSession(currentSession.session_id);
        setSessions(await fetchSessions());
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to save session summary');
      }
    }
  }

  async function toggleMic() {
    if (!roomRef.current) {
      return;
    }
    const next = !micEnabled;
    await roomRef.current.localParticipant.setMicrophoneEnabled(next);
    setMicEnabled(next);
  }

  async function runDiagnosis(issue: string) {
    setError('');
    try {
      const result = session
        ? await diagnoseSession(session.session_id, issue, dishStyle)
        : await diagnose(issue, dishStyle);
      setDiagnosis(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to diagnose dish');
    }
  }

  return (
    <main className="app-shell">
      <section className="workspace">
        <div className="topbar">
          <div>
            <p className="eyebrow">Dish Doctor</p>
            <h1>Cooking rescue tutor</h1>
          </div>
          <div className="status-pill" data-state={connectionState}>
            <span className="status-dot" />
            {status}
          </div>
        </div>

        <div className="control-band">
          <label className="field">
            <span>Cook</span>
            <input value={cookName} onChange={(event) => setCookName(event.target.value)} />
          </label>
          <label className="field">
            <span>Dish context</span>
            <input value={dishStyle} onChange={(event) => setDishStyle(event.target.value)} />
          </label>
          <div className="button-row">
            {!session ? (
              <button className="primary-button" type="button" onClick={startVoiceSession}>
                <PhoneCall size={18} />
                Start
              </button>
            ) : (
              <button className="danger-button" type="button" onClick={stopVoiceSession}>
                <PhoneOff size={18} />
                End
              </button>
            )}
            <button className="icon-button" type="button" onClick={toggleMic} disabled={!session} title="Microphone">
              {micEnabled ? <Mic size={19} /> : <MicOff size={19} />}
            </button>
          </div>
        </div>

        {error ? <div className="error-box">{error}</div> : null}

        <div className="main-grid">
          <section className="tool-panel">
            <div className="panel-heading">
              <Stethoscope size={20} />
              <h2>Diagnosis</h2>
            </div>
            <div className="quick-grid">
              {QUICK_ISSUES.map((issue) => {
                const Icon = issue.icon;
                return (
                  <button key={issue.id} type="button" onClick={() => void runDiagnosis(issue.id)}>
                    <Icon size={18} />
                    {issue.label}
                  </button>
                );
              })}
            </div>

            {diagnosis ? (
              <div className="diagnosis-result">
                <div className="diagnosis-title">
                  <span>{diagnosis.issue.title}</span>
                  {activeRule ? <small>{activeRule.summary}</small> : null}
                </div>
                <div className="result-block">
                  <h3>{diagnosis.primary_fix.label}</h3>
                  <p>{diagnosis.primary_fix.action}</p>
                </div>
                <div className="result-block muted">
                  <h3>Why</h3>
                  <p>{diagnosis.primary_fix.why}</p>
                </div>
                <div className="result-split">
                  <div>
                    <h3>Ask</h3>
                    <p>{diagnosis.diagnostic_questions[0]}</p>
                  </div>
                  <div>
                    <h3>Avoid</h3>
                    <p>{diagnosis.avoid[0]}</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="empty-state">
                <RefreshCcw size={20} />
                <span>No diagnosis selected</span>
              </div>
            )}
          </section>

          <section className="transcript-panel">
            <div className="panel-heading">
              <Mic size={20} />
              <h2>Transcript</h2>
            </div>
            <div className="transcript-list">
              {transcript.length === 0 ? (
                <div className="empty-state compact">Waiting for speech</div>
              ) : (
                transcript.map((line) => (
                  <div className={`transcript-line ${line.role}`} key={line.id}>
                    <strong>{line.speaker}</strong>
                    <span>{line.text}</span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        <section className="history-band">
          <div className="panel-heading">
            <RefreshCcw size={18} />
            <h2>Recent Sessions</h2>
          </div>
          <div className="history-list">
            {sessions.length === 0 ? (
              <span className="history-empty">No saved sessions</span>
            ) : (
              sessions.slice(0, 5).map((item) => (
                <article key={item.id} className="history-item">
                  <span>{new Date(item.created_at).toLocaleString()}</span>
                  <p>{item.summary ?? 'Session in progress'}</p>
                </article>
              ))
            )}
          </div>
        </section>
      </section>
      <div ref={audioRef} className="audio-sink" />
    </main>
  );
}

export default App;

