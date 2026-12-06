"use client";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  COLORS,
  Person,
  History,
  Result,
  demoRoster,
  defaultRoster,
  DEFAULT_BRAND,
  validateBrand,
  type Brand,
  download,
  readData,
  writeData,
  validateRoster,
  readPhoto,
} from "./game/model";
import { secureShuffle, randomSeed } from "./game/engine.mjs";
import { SoundSettings } from "./game/MusicControls";
import { Sound } from "./game/sound";
import { Face } from "./game/Pony";
import { Modal } from "./game/Modal";
import { PortraitEditor } from "./game/PortraitEditor";
import { Race } from "./game/Race";
import Scene3D, { FrameState } from "./game/Scene3D";
type View = "lobby" | "draw" | "race" | "results";
const PREVIEW = [{ id: "preview", name: "LUCKY", photo: null }];
export default function Home() {
  const [roster, setRoster] = useState<Person[]>([]),
    [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<View>("lobby"),
    [modal, setModal] = useState<"names" | "history" | "clear" | null>(null);
  const [editing, setEditing] = useState<Person | null>(null),
    [names, setNames] = useState(""),
    [search, setSearch] = useState("");
  const [finalists, setFinalists] = useState<Person[]>([]),
    [reveal, setReveal] = useState(0),
    [demo, setDemo] = useState(false);
  const [seed, setSeed] = useState(0),
    [results, setResults] = useState<Result[]>([]),
    [history, setHistory] = useState<History[]>([]);
  const [muted, setMuted] = useState(false),
    [toast, setToast] = useState(""),
    [busy, setBusy] = useState("");
  const [excludeWinners, setExcludeWinners] = useState(true),
    [fullscreen, setFullscreen] = useState(false);
  const [raceSize, setRaceSize] = useState(6),
    [winnerCount, setWinnerCount] = useState(3);
  const [replay, setReplay] = useState(false);
  const [raceDistance, setRaceDistance] = useState(1000);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [brand, setBrand] = useState<Brand>(DEFAULT_BRAND);
  const previewFrame = useRef<FrameState>({
    time: 0,
    progress: [0],
    speeds: [40],
    running: true,
    finishes: [null],
  });
  const [sound] = useState(() => new Sound());

  const saveChain = useRef(Promise.resolve());
  const saveReady = useRef(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const saved = await readData("roster");
        const old =
          saved === undefined
            ? localStorage.getItem("luckyPonyRoster_v3")
            : null;
        const people = validateRoster(
          saved ?? (old ? JSON.parse(old) : defaultRoster()),
        );
        const h = await readData("history");
        const savedBrand = await readData("brand");
        if (alive) {
          setBrand(validateBrand(savedBrand));
          saveReady.current = true;
          setRoster(people.filter((p) => p.name || p.photo));
          if (Array.isArray(h))
            setHistory(
              h
                .filter(
                  (item) =>
                    item &&
                    Array.isArray(item.results) &&
                    item.results.length >= 2,
                )
                .slice(-100),
            );
        }
      } catch {
        if (alive)
          setToast(
            "Could not read the saved roster. Restore it from a backup file.",
          );
      } finally {
        if (alive) setLoaded(true);
      }
    })();
    return () => {
      alive = false;
      sound.close();
    };
  }, [sound]);
  useEffect(() => {
    if (!loaded || !saveReady.current) return;
    saveChain.current = saveChain.current
      .catch(() => {})
      .then(() => writeData("roster", roster))
      .catch(() =>
        setToast("Could not save on this device. Export a roster backup."),
      );
  }, [roster, loaded]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 5500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    const f = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  useEffect(() => {
    if (view !== "draw" || reveal >= finalists.length) return;
    const stepDelay = Math.max(70, Math.min(650, 4000 / finalists.length));
    const t = setTimeout(
      () => {
        setReveal((n) => n + 1);
        sound?.tone(420 + (reveal % 8) * 90, 0.16);
      },
      reveal === 0 ? stepDelay + 50 : stepDelay,
    );
    return () => clearTimeout(t);
  }, [view, reveal, sound, finalists.length]);
  useEffect(() => {
    if (view !== "results") return;
    sound.finish();
    return () => sound.pause();
  }, [view, sound]);
  useEffect(() => {
    if (view !== "race") {
      sound.setMusicPaused(false);
      sound.setScene(
        view === "draw" ? "draw" : view === "results" ? "results" : "lobby",
      );
    }
  }, [view, sound]);
  const eligible = useMemo(
    () =>
      roster.filter(
        (p) =>
          p.name.trim() &&
          (!excludeWinners ||
            !history.some(
              (h) =>
                !h.demo &&
                h.results.slice(0, h.winners ?? 1).some((r) => r.id === p.id),
            )),
      ),
    [roster, excludeWinners, history],
  );
  const visible = roster.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase()),
  );
  const winnersShown = Math.min(winnerCount, results.length);
  // The home stage shows up to three real riders (those with photos first).
  const previewPick = (
    roster.some((p) => p.photo)
      ? roster.filter((p) => p.photo)
      : roster.filter((p) => p.name.trim())
  ).slice(0, 3);
  const previewKey = previewPick
    .map((p) => `${p.id}:${p.name}:${p.photo?.length ?? 0}:${p.cutout ? 1 : 0}`)
    .join("|");
  const previewPeople = useMemo(
    () => (previewPick.length ? previewPick : PREVIEW),
    // Rebuilding the 3D stage is costly, so only do it when these riders change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [previewKey],
  );
  const startDraw = (isDemo: boolean) => {
    const pool = isDemo ? demoRoster() : eligible;
    if (!isDemo && pool.length < 2) return;
    const size = Math.max(2, Math.min(raceSize, pool.length));
    sound.unlock();
    setDemo(isDemo);
    setReplay(false);
    setFinalists(secureShuffle(pool).slice(0, size));
    setSeed(randomSeed());
    setReveal(0);
    setResults([]);
    setView("draw");
  };
  const complete = (r: Result[], distance: number) => {
    setRaceDistance(distance);
    setResults(r);
    setView("results");
    if (replay) return;
    const next = [
      ...history,
      {
        date: new Date().toISOString(),
        seed,
        results: r,
        winners: Math.min(winnerCount, r.length),
        demo,
        distance,
      },
    ].slice(-100);
    setHistory(next);
    void writeData("history", next).catch(() =>
      setToast("Could not save the race history. Export this race's results."),
    );
  };
  // Rounds are the real (non-demo) races, oldest first: Round 1, Round 2…
  const rounds = history
    .map((h, index) => ({ h, index }))
    .filter(({ h }) => !h.demo);
  const deleteRound = (index: number) => {
    const next = history.filter((_, i) => i !== index);
    setHistory(next);
    void writeData("history", next).catch(() =>
      setToast("Could not save the race history. Export this race's results."),
    );
  };
  const bulkPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = Array.from(files).slice(0, 500);
    const working = [...roster];
    let failures = 0,
      updated = 0;
    for (let i = 0; i < list.length; i++) {
      setBusy(`Processing photo ${i + 1} / ${list.length}`);
      try {
        const f = list[i],
          name = f.name
            .replace(/\.[^.]+$/, "")
            .trim()
            .slice(0, 30),
          source = await readPhoto(f);
        const matches = working
          .map((p, idx) =>
            p.name.toLocaleLowerCase() === name.toLocaleLowerCase() ? idx : -1,
          )
          .filter((idx) => idx >= 0);
        if (matches.length > 1) {
          failures++;
          continue;
        }
        const idx = matches[0] ?? -1;
        if (idx >= 0)
          working[idx] = {
            ...working[idx],
            photo: source,
            source,
            cutout: false,
          };
        else if (working.length < 500)
          working.push({
            id: crypto.randomUUID(),
            name: name || `Rider ${i + 1}`,
            photo: source,
            source,
            cutout: false,
          });
        else {
          failures++;
          continue;
        }
        updated++;
      } catch {
        failures++;
      }
    }
    setRoster(working);
    setBusy("");
    setToast(
      `Imported ${updated} photo(s)${failures ? `; ${failures} skipped (bad format or duplicate name)` : ""}. Click a rider to adjust the portrait.`,
    );
  };
  const saveBrand = (next: Brand) => {
    setBrand(next);
    void writeData("brand", next).catch(() =>
      setToast("Could not save on this device. Export a roster backup."),
    );
  };
  const restore = async (file: File | undefined) => {
    if (!file) return;
    try {
      if (file.size > 100 * 1024 * 1024)
        throw new Error("Backup file is larger than 100MB");
      const data = JSON.parse(await file.text());
      const next = validateRoster(Array.isArray(data) ? data : data.roster);
      if (!Array.isArray(data) && data.brand)
        saveBrand(validateBrand(data.brand));
      setRoster((current) => {
        const map = new Map(current.map((p) => [p.id, p]));
        next.forEach((p) => map.set(p.id, p));
        return [...map.values()].slice(0, 500);
      });
      setToast(`Restored ${next.length} riders.`);
    } catch (e) {
      setToast(`Restore failed: ${String(e)}`);
    }
  };
  return (
    <div
      className={`app-shell ${view !== "lobby" ? "playing" : ""}`}
      style={{ "--brand": brand.color } as CSSProperties}
    >
      <header className="app-header">
        <button
          className="brand"
          onClick={() => {
            if (view === "draw" || view === "results") setView("lobby");
          }}
          aria-label="Lucky Pony home"
        >
          <span className="brand-mark">
            LP<span>★</span>
          </span>
          <span>LUCKY PONY</span>
        </button>
        <div className="header-actions">
          <button
            className="button outline small"
            onClick={async () => {
              try {
                if (document.fullscreenElement) await document.exitFullscreen();
                else await document.documentElement.requestFullscreen();
              } catch {
                setToast("The browser blocked fullscreen. Press F11 instead.");
              }
            }}
          >
            {fullscreen ? "Exit fullscreen" : "Fullscreen"}
          </button>
          <button
            className="icon-button gear"
            aria-label="Settings"
            title="Settings"
            onClick={() => {
              sound.unlock();
              setSettingsOpen(true);
            }}
          >
            ⚙
          </button>
        </div>
      </header>
      <main>
        {view === "lobby" && (
          <>
            <section className="stage">
              <div className="hero-scene">
                {!editing && !settingsOpen && (
                  <Scene3D
                    people={previewPeople}
                    frame={previewFrame}
                    brand={brand}
                    showroom
                    cinematic
                  />
                )}
              </div>
              <div className="stage-heading">
                {brand.logo && (
                  <span className="game-presents">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={brand.logo} alt={brand.name} />
                  </span>
                )}
                <h1 className="game-title">
                  <span className="game-tag">Today</span>
                  <span className="game-word" data-text="WHO RUNS">
                    WHO RUNS
                  </span>
                  <span className="game-word hot" data-text="FIRST?">
                    FIRST?
                  </span>
                </h1>
                <p className="game-ribbon">{brand.name}</p>
              </div>
              <div className="stage-panel">
                <button
                  className="button primary big"
                  disabled={!loaded || !!busy || eligible.length < 2}
                  onClick={() => startDraw(false)}
                >
                  {eligible.length < 2
                    ? `Need ${2 - eligible.length} more rider(s)`
                    : `Draw ${Math.min(raceSize, eligible.length)} & race!`}{" "}
                  <span>🐎</span>
                </button>
              </div>
            </section>
          </>
        )}
        {view === "draw" && (
          <section className="draw-view">
            {demo && <span className="eyebrow">Demo</span>}
            <h1>
              {reveal < finalists.length
                ? "Luck is calling names…"
                : `${finalists.length} riders, ready to ride.`}
            </h1>
            <p>
              {reveal < finalists.length
                ? `${finalists.length} seats, ${finalists.length} hopes.`
                : "Lanes are drawn at random. Cheer for your rider!"}
            </p>
            <div className="finalist-grid">
              {finalists.map((p, i) => (
                <article
                  key={`${seed}-${i}`}
                  className={`finalist-card ${reveal > i ? "revealed" : ""}`}
                  style={
                    {
                      "--card-color": COLORS[i % COLORS.length],
                    } as CSSProperties
                  }
                >
                  <div className="card-back">
                    <span>LP</span>
                    <b>?</b>
                  </div>
                  <div className="card-front">
                    <span className="ticket-label">Lane {i + 1}</span>
                    <Face person={p} />
                    <h2>{p.name}</h2>
                    <span className="ticket-number">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                  </div>
                </article>
              ))}
            </div>
            <div className="draw-controls">
              <button
                className="button outline"
                disabled={reveal < finalists.length}
                onClick={() => setView("lobby")}
              >
                Back to lobby
              </button>
              <button
                className="button primary big"
                disabled={reveal < finalists.length}
                onClick={() => setView("race")}
              >
                Enter the track
              </button>
            </div>
          </section>
        )}
        {view === "race" && (
          <Race
            key={seed}
            initialDistance={raceDistance}
            replay={replay}
            people={finalists}
            seed={seed}
            sound={sound}
            onFinish={complete}
            onExit={() => setView("draw")}
            onSettings={() => setSettingsOpen(true)}
            brand={brand}
            demo={demo}
          />
        )}
        {view === "results" && (
          <section className="results-view">
            <div className="confetti" aria-hidden="true">
              {Array.from({ length: 42 }, (_, i) => (
                <i
                  key={i}
                  style={{
                    left: `${(i * 37) % 100}%`,
                    background: COLORS[i % 6],
                    animationDelay: `${(i % 7) * 0.24}s`,
                  }}
                />
              ))}
            </div>
            {demo && <span className="eyebrow">Demo result</span>}
            <h1>
              {winnersShown > 1
                ? `${winnersShown} lucky winners!`
                : "Today, luck is yours!"}
            </h1>
            <div className="podium">
              {[1, 0, 2]
                .filter((rank) => rank < winnersShown)
                .map((rank) => {
                  const r = results[rank];
                  const p = finalists[r.lane];
                  return (
                    <div
                      key={rank}
                      className={`podium-player place-${rank + 1}`}
                    >
                      <span className="podium-crown">
                        {rank === 0 ? "♛" : "★"}
                      </span>
                      <Face person={p} />
                      <h2>{r.name}</h2>
                      <span>{r.time.toFixed(3)} s</span>
                      <div className="podium-plinth">
                        <strong>{String(rank + 1).padStart(2, "0")}</strong>
                        <span>
                          {winnersShown > 1
                            ? "Winner"
                            : ["Champion", "Runner-up", "Third"][rank]}
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>
            {winnersShown > 3 && (
              <div className="result-rest winners">
                {results.slice(3, winnersShown).map((r, i) => (
                  <span key={r.id}>
                    <b>{String(i + 4).padStart(2, "0")}</b>
                    <strong>{r.name}</strong>
                    <small>{r.time.toFixed(3)} s</small>
                    <i className="trophy">🏆</i>
                  </span>
                ))}
              </div>
            )}
            <div className="result-rest">
              {results.slice(winnersShown).map((r, i) => (
                <span key={r.id}>
                  <b>{String(i + winnersShown + 1).padStart(2, "0")}</b>
                  <strong>{r.name}</strong>
                  <small>{r.time.toFixed(3)} s</small>
                </span>
              ))}
            </div>
            <div className="draw-controls">
              <button
                className="button outline"
                onClick={() =>
                  download(
                    "lucky-pony-results.csv",
                    "\uFEFFRank,Name,Lane,Time (s)\n" +
                      results
                        .map(
                          (r, i) =>
                            `${i + 1},"${(/^[=+@-]/.test(r.name) ? "'" : "") + r.name.replace(/"/g, '""')}",${r.lane + 1},${r.time.toFixed(3)}`,
                        )
                        .join("\n"),
                    "text/csv;charset=utf-8",
                  )
                }
              >
                Export results
              </button>
              <button
                className="button primary"
                onClick={() => setView("lobby")}
              >
                Race again
              </button>
              <button
                className="text-button"
                onClick={() => {
                  setReplay(true);
                  setView("race");
                }}
              >
                Replay this race ↻
              </button>
            </div>
            <p className="muted">Everyone has finished</p>
          </section>
        )}
      </main>

      {settingsOpen && (
        <div className="settings-scrim">
          <button
            className="settings-backdrop"
            aria-label="Close settings"
            onClick={() => setSettingsOpen(false)}
          />
          <aside className="settings-panel" aria-label="Settings">
            <header className="settings-head">
              <h2>Settings</h2>
              <button
                className="icon-button"
                aria-label="Close settings"
                onClick={() => setSettingsOpen(false)}
              >
                ×
              </button>
            </header>
            <section className="settings-block">
              <h3>Race</h3>
              <div className="settings-row">
                <div className="draw-settings">
                  <label className="number-field">
                    Riders
                    <input
                      type="number"
                      min={2}
                      max={200}
                      value={raceSize}
                      onChange={(e) => {
                        const v = Math.max(2, Math.round(+e.target.value) || 2);
                        setRaceSize(v);
                        setWinnerCount((w) => Math.min(w, v));
                      }}
                    />
                  </label>
                  <label className="number-field">
                    Winners
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, raceSize)}
                      value={winnerCount}
                      onChange={(e) => {
                        const v = Math.max(
                          1,
                          Math.min(raceSize, Math.round(+e.target.value) || 1),
                        );
                        setWinnerCount(v);
                      }}
                    />
                  </label>
                </div>
                <label className="number-field">
                  Track distance
                  <select
                    aria-label="Track distance"
                    disabled={view === "race"}
                    value={raceDistance}
                    onChange={(e) => setRaceDistance(+e.target.value)}
                  >
                    {[1000, 1200, 1600, 2400].map((d) => (
                      <option key={d} value={d}>
                        {d.toLocaleString()} m
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={excludeWinners}
                  onChange={(e) => setExcludeWinners(e.target.checked)}
                />
                Skip past winners <span>({eligible.length} eligible)</span>
              </label>
              <div className="settings-row">
                <button
                  className="button outline small"
                  onClick={() => setModal("history")}
                >
                  Race history
                </button>
              </div>
            </section>
            <section className="settings-block">
              <h3>Event branding</h3>
              <div className="settings-row">
                <label className="number-field brand-name">
                  Event name
                  <input
                    type="text"
                    maxLength={40}
                    value={brand.name}
                    onChange={(e) =>
                      saveBrand({ ...brand, name: e.target.value })
                    }
                    onBlur={() => saveBrand(validateBrand(brand))}
                  />
                </label>
                <label className="number-field">
                  Accent colour
                  <input
                    type="color"
                    value={brand.color}
                    onChange={(e) =>
                      saveBrand({ ...brand, color: e.target.value })
                    }
                  />
                </label>
              </div>
              <div className="settings-row">
                {brand.logo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="brand-preview" src={brand.logo} alt="Logo" />
                )}
                <label className="button outline small">
                  {brand.logo ? "Replace logo" : "Add your logo"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      readPhoto(file)
                        .then((logo) => saveBrand({ ...brand, logo }))
                        .catch((error) =>
                          setToast(String(error.message ?? error)),
                        );
                    }}
                  />
                </label>
                {brand.logo && (
                  <button
                    className="text-button danger"
                    onClick={() => saveBrand({ ...brand, logo: null })}
                  >
                    Remove logo
                  </button>
                )}
              </div>
              <p className="muted">
                The name and logo appear on the title, the trackside boards and
                the infield monument. They stay in this browser.
              </p>
            </section>
            <section className="settings-block">
              <h3>Sound</h3>
              <SoundSettings sound={sound} muted={muted} setMuted={setMuted} />
            </section>
            <section className="roster-section settings-block">
              <div className="section-heading">
                <div>
                  <h2>
                    Riders & photos{" "}
                    <span className="count-pill">{roster.length}</span>
                  </h2>
                </div>
              </div>
              <div className="roster-toolbar">
                <div className="row">
                  <button
                    className="button ink small"
                    disabled={!loaded || !!busy}
                    onClick={() => setModal("names")}
                  >
                    + Import names
                  </button>
                  <label
                    className={`button outline small ${busy ? "disabled" : ""}`}
                  >
                    ▧ Bulk photos
                    <input
                      type="file"
                      multiple
                      accept="image/png,image/jpeg,image/webp"
                      hidden
                      disabled={!loaded || !!busy}
                      onChange={(e) => {
                        void bulkPhotos(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <button
                    className="text-button"
                    disabled={!loaded || !!busy}
                    onClick={() =>
                      setEditing({
                        id: crypto.randomUUID(),
                        name: "",
                        photo: null,
                      })
                    }
                  >
                    Add rider
                  </button>
                </div>
                <input
                  className="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search riders…"
                  aria-label="Search riders"
                />
              </div>
              {!loaded ? (
                <div className="empty-state" role="status">
                  Loading the saved roster…
                </div>
              ) : !roster.length ? (
                <div className="empty-state">
                  <h3>The stable is empty 🐴</h3>
                  <button
                    className="button outline"
                    onClick={() => setModal("names")}
                  >
                    Add rider
                  </button>
                </div>
              ) : (
                <div className="roster-grid">
                  {visible.map((p) => {
                    const idx = roster.indexOf(p);
                    return (
                      <div
                        className="person-card"
                        key={p.id}
                        style={
                          {
                            "--card-color": COLORS[idx % COLORS.length],
                          } as CSSProperties
                        }
                      >
                        <button
                          className="person-delete"
                          disabled={!!busy}
                          title={`Remove ${p.name || "Unnamed"}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setRoster((current) =>
                              current.filter((x) => x.id !== p.id),
                            );
                          }}
                        >
                          ×
                        </button>
                        <button
                          className="person-card-main"
                          disabled={!!busy}
                          onClick={() => setEditing(p)}
                        >
                          <span className="person-number">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <Face person={p} />
                          <strong>{p.name || "Unnamed"}</strong>
                          <span
                            className={`person-status ${p.photo ? "has-photo" : ""}`}
                            aria-hidden
                          >
                            {p.cutout ? "✓" : p.photo ? "✎" : "+"}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                  {!visible.length && (
                    <p className="muted">No rider with that name.</p>
                  )}
                </div>
              )}
              <div className="roster-bottom">
                <div className="row">
                  <button
                    className="text-button"
                    disabled={!roster.length}
                    onClick={() =>
                      download(
                        "lucky-pony-setup.json",
                        JSON.stringify({ version: 2, brand, roster }),
                      )
                    }
                  >
                    Export backup
                  </button>
                  <label className="text-button">
                    Restore backup
                    <input
                      type="file"
                      accept=".json"
                      hidden
                      disabled={!!busy}
                      onChange={(e) => {
                        void restore(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <button
                    className="text-button danger"
                    disabled={!roster.length || !!busy}
                    onClick={() => setModal("clear")}
                  >
                    Clear
                  </button>
                </div>
              </div>
            </section>
          </aside>
        </div>
      )}
      {editing && (
        <PortraitEditor
          person={editing}
          onClose={() => setEditing(null)}
          onSave={(p) => {
            setRoster((current) =>
              current.some((item) => item.id === p.id)
                ? current.map((item) => (item.id === p.id ? p : item))
                : [...current, p],
            );
            setEditing(null);
            setToast("Rider saved.");
          }}
        />
      )}
      {modal === "names" && (
        <Modal title="Import riders" onClose={() => setModal(null)}>
          <div className="modal-content">
            <p>
              One name per line, or separated by commas. People with the same
              name are drawn as separate entries.
            </p>
            <textarea
              className="name-input"
              rows={9}
              value={names}
              onChange={(e) => setNames(e.target.value)}
              placeholder={"Alex\nAmy\nSam"}
            />
            <span className="muted">
              Added to the current roster. Photos named “Name.jpg” are matched
              in bulk.
            </span>
          </div>
          <footer className="modal-footer">
            <button
              className="button primary"
              disabled={!names.trim()}
              onClick={() => {
                const next = names
                  .split(/[\n\r,，、]+/)
                  .map((n) => n.trim().slice(0, 30))
                  .filter(Boolean);
                if (next.length + roster.length > 500) {
                  setToast("Up to 500 riders are supported");
                  return;
                }
                setRoster((current) => [
                  ...current,
                  ...next.map((name) => ({
                    id: crypto.randomUUID(),
                    name,
                    photo: null,
                  })),
                ]);
                setNames("");
                setModal(null);
              }}
            >
              Add to roster
            </button>
          </footer>
        </Modal>
      )}
      {modal === "clear" && (
        <Modal title="Clear the roster?" onClose={() => setModal(null)}>
          <div className="modal-content">
            <p>
              This removes all {roster.length} riders and their photos. Export a
              backup first; race history is kept.
            </p>
          </div>
          <footer className="modal-footer">
            <button className="button outline" onClick={() => setModal(null)}>
              Keep roster
            </button>
            <button
              className="button danger-fill"
              onClick={() => {
                setRoster([]);
                setModal(null);
              }}
            >
              Clear roster
            </button>
          </footer>
        </Modal>
      )}
      {modal === "history" && (
        <Modal title="Race history" onClose={() => setModal(null)}>
          <div className="modal-content history-list">
            {!rounds.length ? (
              <p>No finished rounds yet.</p>
            ) : (
              rounds.map(({ h, index }, round) => {
                const won = h.winners ?? 1;
                return (
                  <article key={h.date + index}>
                    <header>
                      <strong>Round {round + 1}</strong>
                      <span>
                        {new Date(h.date).toLocaleString("en-GB")} ·{" "}
                        {h.results.length} riders · {won} winner
                        {won === 1 ? "" : "s"}
                      </span>
                      <button
                        className="text-button danger"
                        onClick={() => deleteRound(index)}
                      >
                        Delete round
                      </button>
                    </header>
                    <ul className="history-winners">
                      {h.results.slice(0, won).map((r) => (
                        <li key={r.id}>{r.name}</li>
                      ))}
                    </ul>
                    {h.results.length > won && (
                      <p>
                        Also ran:{" "}
                        {h.results
                          .slice(won)
                          .map((r) => r.name)
                          .join(", ")}
                      </p>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </Modal>
      )}
      {(toast || busy) && (
        <div className="toast" role="status" aria-live="polite">
          {busy || toast}
        </div>
      )}
    </div>
  );
}
