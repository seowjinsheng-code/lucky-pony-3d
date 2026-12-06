import { useState } from "react";
import type { Sound } from "./sound";

export function MusicControls({ sound }: { sound: Sound }) {
  const [enabled, setEnabled] = useState(sound.musicEnabled);
  const [volume, setVolume] = useState(Math.round(sound.musicVolume * 100));
  return (
    <details className="music-settings">
      <summary
        aria-label="Background music settings"
        onClick={() => sound.unlock()}
      >
        ♫ Music
      </summary>
      <div className="music-panel">
        <strong>Background music</strong>
        <span>Life of Riley · Kevin MacLeod</span>
        <button
          type="button"
          aria-pressed={enabled}
          onClick={() => {
            sound.unlock();
            sound.setMusicEnabled(!enabled);
            setEnabled(!enabled);
          }}
        >
          {enabled ? "Turn music off" : "Turn music on"}
        </button>
        <label>
          Music volume <b>{volume}%</b>
          <input
            aria-label="Music volume"
            type="range"
            min="0"
            max="100"
            value={volume}
            onChange={(e) => {
              const v = +e.target.value;
              setVolume(v);
              sound.setMusicVolume(v / 100);
              sound.unlock();
            }}
          />
        </label>
        <small>Music dips automatically for the countdown and the finish</small>
        <a href="/audio/credits.html" target="_blank" rel="noreferrer">
          Music and sound credits ↗
        </a>
      </div>
    </details>
  );
}

// Everything about sound in one place, for the settings panel.
export function SoundSettings({
  sound,
  muted,
  setMuted,
}: {
  sound: Sound;
  muted: boolean;
  setMuted: (value: boolean) => void;
}) {
  const [music, setMusic] = useState(sound.musicEnabled);
  const [musicVolume, setMusicVolume] = useState(
    Math.round(sound.musicVolume * 100),
  );
  const [effects, setEffects] = useState(65);
  return (
    <div className="sound-settings">
      <label className="switch-row">
        <input
          type="checkbox"
          checked={music}
          onChange={(e) => {
            sound.unlock();
            sound.setMusicEnabled(e.target.checked);
            setMusic(e.target.checked);
          }}
        />
        Music
        <input
          aria-label="Music volume"
          type="range"
          min="0"
          max="100"
          value={musicVolume}
          onChange={(e) => {
            const v = +e.target.value;
            setMusicVolume(v);
            sound.setMusicVolume(v / 100);
            sound.unlock();
          }}
        />
      </label>
      <label className="switch-row">
        <input
          type="checkbox"
          checked={!muted}
          onChange={(e) => {
            sound.unlock();
            sound.setEnabled(e.target.checked);
            setMuted(!e.target.checked);
          }}
        />
        Race sounds
        <input
          aria-label="Sound volume"
          type="range"
          min="0"
          max="100"
          value={effects}
          onChange={(e) => {
            const v = +e.target.value;
            setEffects(v);
            sound.setVolume(v / 100);
          }}
        />
      </label>
      <a href="/audio/credits.html" target="_blank" rel="noreferrer">
        Music and sound credits
      </a>
    </div>
  );
}
