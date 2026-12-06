import { useEffect, useRef, useState } from "react";
import { advanceRace, createRace, rankRace, sampleRace } from "./engine.mjs";
import { COLORS, type Person, type Result, type Brand } from "./model";
import { racePoint } from "./course.mjs";
import { Face } from "./Pony";
import { Sound } from "./sound";
import Scene3D, { FrameState, CameraMode } from "./Scene3D";
export function Race({
  people,
  seed,
  sound,
  onFinish,
  onExit,
  onSettings,
  brand,
  demo,
  initialDistance = 1000,
}: {
  people: Person[];
  seed: number;
  sound: Sound;
  onFinish: (results: Result[], distance: number) => void;
  onExit: () => void;
  onSettings: () => void;
  brand: Brand;
  demo: boolean;
  initialDistance?: number;
  replay?: boolean;
}) {
  const tickRef = useRef<((now: number) => void) | null>(null);
  const race = useRef(createRace(seed, people.length, initialDistance));
  const distance = initialDistance;
  const [phase, setPhase] = useState<
    "ready" | "countdown" | "racing" | "finished"
  >("ready");
  const [paused, setPaused] = useState(false),
    [count, setCount] = useState(3);
  const [time, setTime] = useState(0),
    [order, setOrder] = useState(people.map((_, i) => i));
  const [progress, setProgress] = useState(people.map(() => 0));
  const [finished, setFinished] = useState<number[]>([]);
  const immersive = true;
  const [audioReady, setAudioReady] = useState(false),
    [, setAudioFailed] = useState(false);
  const [event, setEvent] = useState(
    `${people.length} riders are set. Good luck!`,
  );
  const lastEvent = useRef({ leader: 0, time: 0, final: false, finish: false });
  const starting = useRef(false);
  const [finishTimes, setFinishTimes] = useState<(number | null)[]>(
    people.map(() => null),
  );
  const [cameraMode, setCameraMode] = useState<CameraMode>("overview"),
    [focus, setFocus] = useState(0),
    [renderError, setRenderError] = useState(false);
  const frameState = useRef<FrameState>({
    time: 0,
    progress: people.map(() => 0),
    speeds: people.map(() => 0),
    running: false,
    finishes: people.map(() => null),
  });
  const onFinishRef = useRef(onFinish);
  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);
  useEffect(() => {
    frameState.current.running = phase === "racing" && !paused;
  }, [phase, paused]);
  useEffect(() => {
    let alive = true;
    void sound.ready().then((ok) => {
      if (alive) {
        setAudioReady(true);
        setAudioFailed(!ok);
      }
    });
    return () => {
      alive = false;
      sound.pause();
    };
  }, [sound]);
  useEffect(() => {
    if (phase === "racing" && !paused) {
      if (frameState.current.time === 0) sound.horn();
      sound.race(frameState.current.time);
    } else sound.stopRace();
    if (paused) sound.pause();
    return () => sound.stopRace();
  }, [phase, paused, sound]);
  useEffect(() => {
    sound.setScene(
      phase === "countdown"
        ? "countdown"
        : phase === "racing"
          ? "race"
          : "lobby",
    );
    sound.setMusicPaused(paused);
    return () => sound.setMusicPaused(false);
  }, [phase, paused, sound]);
  useEffect(() => {
    const handler = () => {
      if (document.hidden) setPaused(true);
    };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, []);
  useEffect(() => {
    if (phase !== "countdown" || paused) return;
    if (count > 0) sound.tone(480, 0.12);
    const timer = setTimeout(
      () => {
        if (count > 0) setCount(count - 1);
        else setPhase("racing");
      },
      count > 0 ? 850 : 450,
    );
    return () => clearTimeout(timer);
  }, [phase, count, paused, sound]);
  useEffect(() => {
    if (phase !== "racing" || paused) return;
    let last = performance.now(),
      lastHud = 0;
    // Re-rendering the standings list and minimap is O(field size): each tick
    // touches one row/dot per racer, so large fields back off to a slower
    // refresh instead of paying a 6-racer price 5.5x more often at 28.
    const hudInterval = 180 + Math.max(0, people.length - 6) * 12;
    const tick = (now: number) => {
      const dt = Math.max(0, (now - last) / 1000);
      last = now;
      if (dt > 0.75) {
        setPaused(true);
        return;
      }
      // After a slow frame the race resumes where it was instead of leaping
      // ahead by the lost time, so a hitch never looks like a teleport.
      advanceRace(race.current, Math.min(dt, 0.05));
      frameState.current = sampleRace(race.current);
      if (now - lastHud > hudInterval) {
        setTime(race.current.time);
        const ranked = rankRace(race.current);
        setOrder(ranked);
        setProgress(frameState.current.progress);
        setFinishTimes(frameState.current.finishes);
        const leader = ranked[0],
          r = race.current;
        if (r.horses[leader].finish !== null && !lastEvent.current.finish) {
          lastEvent.current.finish = true;
          setEvent(`${people[leader].name} crosses the line first!`);
          sound.finish();
        } else if (
          r.horses[leader].position / distance > 0.8 &&
          !lastEvent.current.final
        ) {
          lastEvent.current.final = true;
          setEvent(
            `Final ${Math.round(distance * 0.2)} m! Sprint for the line!`,
          );
          sound.cheer();
        } else if (
          r.time - lastEvent.current.time > 2.5 &&
          !lastEvent.current.finish
        ) {
          if (leader !== lastEvent.current.leader && r.time > 2) {
            setEvent(`${people[leader].name} takes the lead!`);
            sound.cheer();
            lastEvent.current.time = r.time;
          } else {
            const boosted = r.horses.find((h) => h.boost > 0.55);
            if (boosted) {
              setEvent(`${people[boosted.lane].name} makes a move!`);
              sound.boost();
              lastEvent.current.time = r.time;
            }
          }
        }
        lastEvent.current.leader = leader;
        setFinished(
          race.current.horses
            .filter((h) => h.finish !== null)
            .map((h) => h.lane),
        );
        lastHud = now;
      }
      if (race.current.horses.every((h) => h.finish !== null)) {
        tickRef.current = null;
        setPhase("finished");
        frameState.current.running = false;
        const results = rankRace(race.current).map((lane) => ({
          id: people[lane].id,
          name: people[lane].name,
          lane,
          time: race.current.horses[lane].finish!,
        }));
        onFinishRef.current(results, distance);
        return;
      }
    };
    tickRef.current = tick;
    return () => {
      tickRef.current = null;
    };
  }, [phase, paused, people, sound, distance]);
  const start = () => {
    if (renderError || !audioReady || starting.current) return;
    starting.current = true;
    sound.unlock();
    setPaused(false);
    setCameraMode("broadcast");
    setPhase("countdown");
  };
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (
        e.code !== "Space" ||
        /INPUT|TEXTAREA|BUTTON|SELECT/.test(
          (e.target as HTMLElement).tagName,
        ) ||
        document.querySelector("dialog[open]")
      )
        return;
      e.preventDefault();
      if (phase === "ready") start();
      else if (phase !== "finished") setPaused((p) => !p);
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  });
  return (
    <section
      className={`race-view ${immersive ? "immersive" : ""} ${progress.some((p) => p > 0.8) ? "final-stretch" : ""}`}
    >
      <div className="race-top-actions">
        <button
          className="hud-button"
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else
              void document.documentElement.requestFullscreen().catch(() => {
                /* The browser may refuse; F11 still works. */
              });
          }}
        >
          Fullscreen
        </button>
        <button
          className="hud-button"
          aria-label="Settings"
          title="Settings"
          onClick={onSettings}
        >
          ⚙
        </button>
      </div>
      <div className="race-heading">
        <div>
          {demo && <span className="eyebrow">Demo race</span>}
          <h1>
            {phase === "ready"
              ? `${people.length} riders, one lucky race.`
              : paused
                ? "Race paused"
                : phase === "countdown"
                  ? "On your marks!"
                  : finished.length
                    ? `${people[order[0]].name} wins!`
                    : "Full gallop!"}
          </h1>
        </div>
        <div className="race-clock">
          <span>{phase === "racing" && !paused ? "Live" : "Time"}</span>
          <strong>
            {time.toFixed(1)}
            <small>s</small>
          </strong>
        </div>
      </div>
      <div className="race-layout">
        <div className="stadium">
          <div className="race-announcer" role="status" key={event}>
            {event}
          </div>
          <Scene3D
            tick={tickRef}
            distance={distance}
            people={people}
            frame={frameState}
            cameraMode={cameraMode}
            brand={brand}
            focus={focus}
            onError={() => {
              setRenderError(true);
              setPaused(true);
            }}
          />
          <div className="scene-hud">
            <span>{distance.toLocaleString()} m</span>
          </div>
          <div className="course-map" aria-label="Live positions on the oval">
            <svg
              viewBox="-24 -47 170 94"
              role="img"
              aria-label={`Positions of ${people.length} riders on the oval`}
            >
              <path
                d="M20 28 H100 A28 28 0 0 0 100 -28 H20 A28 28 0 0 0 20 28"
                fill="none"
                stroke="#f1dab0"
                strokeWidth="23"
              />
              <path
                d="M20 28 H100 A28 28 0 0 0 100 -28 H20 A28 28 0 0 0 20 28"
                fill="none"
                stroke="#b89661"
                strokeDasharray="3 3"
              />
              <path d="M60 16 V40" stroke="white" strokeWidth="2" />
              {people.map((person, lane) => {
                const p = racePoint(
                  progress[lane],
                  lane,
                  0,
                  distance,
                  people.length,
                );
                return (
                  <g key={person.id}>
                    <circle
                      cx={p.x}
                      cy={p.z}
                      r="4.3"
                      fill={COLORS[lane % COLORS.length]}
                      stroke="white"
                      strokeWidth="1"
                    />
                    <text
                      x={p.x}
                      y={p.z + 1.7}
                      textAnchor="middle"
                      fontSize="5.5"
                      fontWeight="bold"
                      fill="#183c36"
                    >
                      {lane + 1}
                    </text>
                  </g>
                );
              })}
            </svg>
            <span>Oval course</span>
          </div>
          <div className="camera-controls" aria-label="Camera">
            {(
              [
                ["broadcast", "Broadcast"],
                ["follow", "Follow"],
                ["overview", "Aerial"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                className={cameraMode === mode ? "active" : ""}
                onClick={() => setCameraMode(mode)}
              >
                {label}
              </button>
            ))}
            {cameraMode === "follow" && (
              <select
                value={focus}
                onChange={(e) => setFocus(+e.target.value)}
                aria-label="Rider to follow"
              >
                {people.map((p, i) => (
                  <option key={p.id} value={i}>
                    {i + 1} · {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          {(phase === "countdown" || (paused && phase !== "ready")) && (
            <div className="race-overlay" aria-live="assertive">
              {paused ? (
                <>
                  <strong className="pause-word">Paused</strong>
                  <button
                    className="button primary"
                    disabled={renderError}
                    onClick={() => {
                      sound.unlock();
                      setPaused(false);
                    }}
                  >
                    Resume
                  </button>
                </>
              ) : (
                <strong className="countdown" key={count}>
                  {count || "GO!"}
                </strong>
              )}
            </div>
          )}
          <div className="track-caption">
            <span>
              {finished.length} / {people.length} finished
            </span>
          </div>
        </div>
        <aside className="leaderboard">
          <h2>Standings</h2>
          <div className="standings-list">
            {people.map((_, lane) => {
              // Rows keep their DOM position; CSS order moves them, so a rank
              // change restyles a row instead of moving 28 nodes.
              const index = Math.max(0, order.indexOf(lane));
              return (
                <button
                  className={`standing ${cameraMode === "follow" && focus === lane ? "watching" : ""}`}
                  title={`Follow ${people[lane].name}`}
                  key={lane}
                  style={{ order: index }}
                  onClick={() => {
                    setFocus(lane);
                    setCameraMode("follow");
                  }}
                >
                  <b className={index === 0 ? "gold" : ""}>
                    {phase === "ready" || phase === "countdown"
                      ? "—"
                      : String(index + 1).padStart(2, "0")}
                  </b>
                  <Face person={people[lane]} />
                  <div>
                    <strong>{people[lane].name}</strong>
                    <span>
                      {finished.includes(lane)
                        ? `${finishTimes[lane]?.toFixed(3)} s`
                        : `Lane ${lane + 1} · ${Math.floor(progress[lane] * 100)}%`}
                    </span>
                    <i
                      style={{
                        transform: `scaleX(${Math.max(0.03, progress[lane])})`,
                        background: COLORS[lane % COLORS.length],
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      </div>
      <div className="race-controls">
        <button
          className="button outline"
          disabled={phase === "racing" || phase === "countdown"}
          onClick={onExit}
        >
          Back
        </button>
        {phase === "ready" ? (
          <button
            className="button primary big"
            disabled={renderError || !audioReady}
            onClick={start}
          >
            {audioReady ? "Start the race" : "Loading sound…"}
          </button>
        ) : phase !== "finished" ? (
          <button
            className="button primary"
            disabled={renderError}
            onClick={() => {
              sound.unlock();
              setPaused((p) => !p);
            }}
          >
            {paused ? "Resume" : "Pause"}
          </button>
        ) : null}
      </div>
    </section>
  );
}
