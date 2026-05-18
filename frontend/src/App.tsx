import { useEffect, useRef, useState } from 'react';
import { AudioLines, ChefHat, ClipboardCheck, Mic, MicOff, PhoneCall, PhoneOff, Signal } from 'lucide-react';
import {
  ConnectionState,
  createLocalAudioTrack,
  LocalAudioTrack,
  Room,
  RoomEvent,
  Track,
} from 'livekit-client';
import { createSession, endSession, evaluateDrillAnswer, fetchDrills, recordMessage } from './api';
import type { CreateSessionResponse, Drill, DrillEvaluation } from './types';

const FALLBACK_DRILLS: Drill[] = [
  {
    id: 'flavor-balance',
    title: 'Flavor Balance Drill',
    question: 'Your tomato sauce is salty enough, but it tastes flat and dull. What would you try first, and why?',
  },
];

type MeterState = {
  context: AudioContext;
  frame: number;
};

type SpeechRecognitionResultLike = {
  isFinal: boolean;
  0: {
    transcript: string;
  };
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
};

type SpeechRecognitionErrorLike = {
  error: string;
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorLike) => void) | null;
  onend: (() => void) | null;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognition(): SpeechRecognitionConstructor | undefined {
  const speechWindow = window as typeof window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
}

function App() {
  const [session, setSession] = useState<CreateSessionResponse | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [micEnabled, setMicEnabled] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [agentJoined, setAgentJoined] = useState(false);
  const [status, setStatus] = useState('Ready');
  const [error, setError] = useState('');
  const [isStarting, setIsStarting] = useState(false);
  const [isEnding, setIsEnding] = useState(false);
  const [answerTranscript, setAnswerTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [evaluation, setEvaluation] = useState<DrillEvaluation | null>(null);
  const [answerStatus, setAnswerStatus] = useState('Ready');
  const [isListeningForAnswer, setIsListeningForAnswer] = useState(false);
  const [isCheckingAnswer, setIsCheckingAnswer] = useState(false);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [drills, setDrills] = useState<Drill[]>(FALLBACK_DRILLS);
  const [currentDrillIndex, setCurrentDrillIndex] = useState(0);

  const roomRef = useRef<Room | null>(null);
  const audioRef = useRef<HTMLDivElement | null>(null);
  const localAudioTrackRef = useRef<LocalAudioTrack | null>(null);
  const meterRef = useRef<MeterState | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const ignoreRecognitionEndRef = useRef(false);
  const advanceTimerRef = useRef<number | null>(null);
  const finalAnswerRef = useRef('');
  const interimAnswerRef = useRef('');

  useEffect(() => {
    let cancelled = false;

    void fetchDrills()
      .then((loadedDrills) => {
        if (!cancelled && loadedDrills.length > 0) {
          setDrills(loadedDrills);
          setCurrentDrillIndex(0);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
    };
  }, []);

  function stopMeter() {
    if (meterRef.current) {
      cancelAnimationFrame(meterRef.current.frame);
      void meterRef.current.context.close();
      meterRef.current = null;
    }
    setMicLevel(0);
  }

  async function startMeter(track: LocalAudioTrack) {
    stopMeter();

    const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) {
      return;
    }

    const context = new AudioContextClass();
    await context.resume();

    const source = context.createMediaStreamSource(new MediaStream([track.mediaStreamTrack]));
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);

    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (const value of data) {
        const centered = (value - 128) / 128;
        sum += centered * centered;
      }
      const rms = Math.sqrt(sum / data.length);
      setMicLevel(Math.min(1, rms * 5));
      const frame = requestAnimationFrame(tick);
      if (meterRef.current) {
        meterRef.current.frame = frame;
      }
    };

    const frame = requestAnimationFrame(tick);
    meterRef.current = { context, frame };
  }

  function clearAdvanceTimer() {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }

  function resetAnswerState(statusText = 'Ready') {
    clearAdvanceTimer();
    setAnswerTranscript('');
    setInterimTranscript('');
    setEvaluation(null);
    setAnswerStatus(statusText);
    setIsAdvancing(false);
    finalAnswerRef.current = '';
    interimAnswerRef.current = '';
  }

  function advanceToNextDrill() {
    setCurrentDrillIndex((index) => (index + 1) % drills.length);
    resetAnswerState('Ready');
  }

  async function checkAnswer(answer: string) {
    const trimmedAnswer = answer.trim();
    if (!trimmedAnswer) {
      setAnswerStatus('No answer heard');
      return;
    }

    setIsCheckingAnswer(true);
    setAnswerStatus('Checking');
    setError('');

    try {
      const currentDrill = drills[currentDrillIndex] ?? FALLBACK_DRILLS[0];
      const result = await evaluateDrillAnswer(currentDrill.id, trimmedAnswer);
      setEvaluation(result);
      setAnswerStatus(result.correct ? 'Correct - next problem' : result.label);

      if (session) {
        void recordMessage(session.session_id, 'user', trimmedAnswer).catch(() => undefined);
        void recordMessage(session.session_id, 'assistant', result.feedback).catch(() => undefined);
      }

      if (result.correct) {
        setIsAdvancing(true);
        clearAdvanceTimer();
        advanceTimerRef.current = window.setTimeout(() => {
          advanceToNextDrill();
        }, 1700);
      }
    } catch (err) {
      setAnswerStatus('Ready');
      setError(err instanceof Error ? err.message : 'Unable to check answer');
    } finally {
      setIsCheckingAnswer(false);
    }
  }

  function startAnswerCapture() {
    if (isListeningForAnswer || isCheckingAnswer || isAdvancing) {
      return;
    }

    clearAdvanceTimer();
    const Recognition = getSpeechRecognition();
    if (!Recognition) {
      setError('This browser does not support built-in speech recognition. Try Chrome for the answer-check button.');
      return;
    }

    setError('');
    setEvaluation(null);
    setAnswerTranscript('');
    setInterimTranscript('');
    setAnswerStatus('Listening');
    ignoreRecognitionEndRef.current = false;
    finalAnswerRef.current = '';
    interimAnswerRef.current = '';

    const recognition = new Recognition();
    recognition.lang = 'en-US';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let finalText = finalAnswerRef.current;
      let interimText = '';

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = result[0].transcript;
        if (result.isFinal) {
          finalText = `${finalText} ${transcript}`.trim();
        } else {
          interimText = `${interimText} ${transcript}`.trim();
        }
      }

      finalAnswerRef.current = finalText;
      interimAnswerRef.current = interimText;
      setAnswerTranscript(finalText);
      setInterimTranscript(interimText);
    };

    recognition.onerror = (event) => {
      if (ignoreRecognitionEndRef.current || event.error === 'aborted') {
        return;
      }
      setIsListeningForAnswer(false);
      setAnswerStatus('Ready');
      setError(`Speech recognition error: ${event.error}`);
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      setIsListeningForAnswer(false);
      if (ignoreRecognitionEndRef.current) {
        ignoreRecognitionEndRef.current = false;
        return;
      }
      const capturedAnswer = (finalAnswerRef.current || interimAnswerRef.current).trim();
      void checkAnswer(capturedAnswer);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setIsListeningForAnswer(true);
    } catch (err) {
      recognitionRef.current = null;
      setAnswerStatus('Ready');
      setError(err instanceof Error ? err.message : 'Unable to start speech recognition');
    }
  }

  function stopAnswerCapture() {
    recognitionRef.current?.stop();
  }

  async function startVoiceSession() {
    if (isStarting || session) {
      return;
    }

    setError('');
    setStatus('Creating room');
    setAgentJoined(false);
    setIsStarting(true);

    try {
      const created = await createSession('Home Cook');
      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
      });
      roomRef.current = room;

      room.on(RoomEvent.ConnectionStateChanged, (state) => {
        setConnectionState(state);
        setStatus(state);
      });

      room.on(RoomEvent.ParticipantConnected, () => {
        setAgentJoined(true);
      });

      room.on(RoomEvent.ParticipantDisconnected, () => {
        setAgentJoined(room.remoteParticipants.size > 0);
      });

      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind !== Track.Kind.Audio) {
          return;
        }
        const element = track.attach();
        element.autoplay = true;
        audioRef.current?.appendChild(element);
        void element.play().catch(() => {
          setError('Browser blocked audio playback. Click anywhere on the page, then try again.');
        });
      });

      room.on(RoomEvent.TrackUnsubscribed, (track) => {
        track.detach().forEach((element) => element.remove());
      });

      room.on(RoomEvent.Disconnected, () => {
        setConnectionState(ConnectionState.Disconnected);
        setMicEnabled(false);
        setAgentJoined(false);
        setStatus('Disconnected');
        stopMeter();
      });

      await room.connect(created.livekit_url, created.token);
      setStatus('Starting microphone');

      const audioTrack = await createLocalAudioTrack({
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      });

      await room.localParticipant.publishTrack(audioTrack);
      await startMeter(audioTrack);

      localAudioTrackRef.current = audioTrack;
      setSession(created);
      setMicEnabled(true);
      setAgentJoined(room.remoteParticipants.size > 0);
      setStatus('Connected');
    } catch (err) {
      roomRef.current?.disconnect();
      roomRef.current = null;
      localAudioTrackRef.current?.stop();
      localAudioTrackRef.current = null;
      stopMeter();
      setSession(null);
      setMicEnabled(false);
      setConnectionState(ConnectionState.Disconnected);
      setStatus('Ready');
      setError(err instanceof Error ? err.message : 'Unable to start voice session');
    } finally {
      setIsStarting(false);
    }
  }

  function stopVoiceSession() {
    if (isEnding) {
      return;
    }

    setError('');
    setIsEnding(true);
    setStatus('Disconnecting');

    const activeSession = session;
    const activeRoom = roomRef.current;
    const activeTrack = localAudioTrackRef.current;

    if (recognitionRef.current) {
      ignoreRecognitionEndRef.current = true;
      recognitionRef.current.abort();
    }
    recognitionRef.current = null;
    setIsListeningForAnswer(false);
    localAudioTrackRef.current = null;
    roomRef.current = null;
    stopMeter();

    setSession(null);
    setMicEnabled(false);
    setAgentJoined(false);
    setConnectionState(ConnectionState.Disconnected);
    setStatus('Ready');

    if (activeTrack && activeRoom) {
      void activeRoom.localParticipant.unpublishTrack(activeTrack, true).catch(() => {
        activeTrack.stop();
      });
    } else {
      activeTrack?.stop();
    }

    void activeRoom?.disconnect();

    if (activeSession) {
      void endSession(activeSession.session_id).catch(() => undefined);
    }

    setIsEnding(false);
  }

  async function toggleMic() {
    const track = localAudioTrackRef.current;
    if (!track) {
      return;
    }

    if (micEnabled) {
      await track.mute();
      setMicEnabled(false);
      setMicLevel(0);
    } else {
      await track.unmute();
      setMicEnabled(true);
    }
  }

  const connected = connectionState === ConnectionState.Connected;
  const currentDrill = drills[currentDrillIndex] ?? FALLBACK_DRILLS[0];
  const progressLabel = `Problem ${currentDrillIndex + 1} of ${drills.length}`;
  const transcriptDisplay = answerTranscript || interimTranscript || 'No answer captured yet.';
  const answerButtonLabel = isListeningForAnswer
    ? 'Stop and check'
    : isCheckingAnswer
      ? 'Checking'
      : isAdvancing
        ? 'Next problem'
        : 'Answer by voice';
  const resultClassName = evaluation?.correct ? 'result-pill correct' : 'result-pill needs-work';

  return (
    <main className="app-shell">
      <section className="voice-card">
        <header className="app-header">
          <div className="brand-mark">
            <ChefHat size={28} />
          </div>
          <div>
            <p>Dish Doctor</p>
            <h1>Voice cooking tutor</h1>
          </div>
        </header>

        <section className="question-panel">
          <span>{currentDrill.title} / {progressLabel}</span>
          <h2>{currentDrill.question}</h2>
        </section>

        <section className="call-panel">
          <div className="call-state">
            <div className="state-item">
              <Signal size={18} />
              <span>{status}</span>
            </div>
            <div className="state-item">
              <ChefHat size={18} />
              <span>{agentJoined ? 'Tutor joined' : connected ? 'Tutor joining' : 'Tutor idle'}</span>
            </div>
          </div>

          <div className="meter" aria-label="Microphone level">
            <div style={{ transform: `scaleX(${micEnabled ? Math.max(micLevel, 0.02) : 0})` }} />
          </div>

          <div className="actions">
            {!session ? (
              <button className="primary-button" type="button" onClick={startVoiceSession} disabled={isStarting || isEnding}>
                <PhoneCall size={19} />
                {isStarting ? 'Starting' : 'Start call'}
              </button>
            ) : (
              <button className="danger-button" type="button" onClick={stopVoiceSession} disabled={isEnding}>
                <PhoneOff size={19} />
                {isEnding ? 'Ending' : 'End call'}
              </button>
            )}
            <button className="icon-button" type="button" onClick={toggleMic} disabled={!session || isEnding}>
              {micEnabled ? <Mic size={20} /> : <MicOff size={20} />}
            </button>
          </div>
        </section>

        <section className="answer-panel">
          <div className="answer-header">
            <div>
              <span>Answer check</span>
              <h3>{answerStatus}</h3>
            </div>
            {evaluation ? <span className={resultClassName}>{evaluation.correct ? 'Right' : 'Needs work'}</span> : null}
          </div>

          <p className={answerTranscript || interimTranscript ? 'transcript has-text' : 'transcript'}>
            {transcriptDisplay}
          </p>

          {evaluation ? <p className="feedback">{evaluation.feedback}</p> : null}

          <button
            className="secondary-button"
            type="button"
            onClick={isListeningForAnswer ? stopAnswerCapture : startAnswerCapture}
            disabled={isCheckingAnswer || isAdvancing}
          >
            {isListeningForAnswer ? <ClipboardCheck size={19} /> : <AudioLines size={19} />}
            {answerButtonLabel}
          </button>
        </section>

        {error ? <div className="error-box">{error}</div> : null}
      </section>

      <div ref={audioRef} className="audio-sink" />
    </main>
  );
}

export default App;
