import { useRef, useState } from 'react';
import { ChefHat, Mic, MicOff, PhoneCall, PhoneOff, Signal } from 'lucide-react';
import {
  ConnectionState,
  createLocalAudioTrack,
  LocalAudioTrack,
  Room,
  RoomEvent,
  Track,
} from 'livekit-client';
import { createSession, endSession } from './api';
import type { CreateSessionResponse } from './types';

const DRILL = {
  title: 'Flavor Balance Drill',
  question:
    'Your tomato sauce is salty enough, but it tastes flat and dull. What would you try first, and why?',
};

type MeterState = {
  context: AudioContext;
  frame: number;
};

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

  const roomRef = useRef<Room | null>(null);
  const audioRef = useRef<HTMLDivElement | null>(null);
  const localAudioTrackRef = useRef<LocalAudioTrack | null>(null);
  const meterRef = useRef<MeterState | null>(null);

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
          <span>{DRILL.title}</span>
          <h2>{DRILL.question}</h2>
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

        {error ? <div className="error-box">{error}</div> : null}
      </section>

      <div ref={audioRef} className="audio-sink" />
    </main>
  );
}

export default App;
