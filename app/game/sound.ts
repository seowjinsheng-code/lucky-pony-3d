type SampleName = "gallop" | "crowd" | "horn";
export class Sound {
  context: AudioContext | null = null;
  private master: GainNode | null = null;
  private active = true;
  private music: HTMLAudioElement | null = null;
  private musicGain: GainNode | null = null;
  private musicSource: MediaElementAudioSourceNode | null = null;
  private musicOn = true;
  private musicLevel = 0.28;
  private musicPaused = false;
  private scene: "lobby" | "draw" | "countdown" | "race" | "results" = "lobby";
  private duckUntil = 0;
  private duckTimer: ReturnType<typeof setTimeout> | null = null;
  private visibility = () => this.syncMusic();
  get musicEnabled() {
    return this.musicOn;
  }
  get musicVolume() {
    return this.musicLevel;
  }
  setMusicEnabled(value: boolean) {
    this.musicOn = value;
    this.syncMusic();
  }
  setMusicVolume(value: number) {
    this.musicLevel = Math.max(0, Math.min(1, value));
    this.syncMusic();
  }
  setMusicPaused(value: boolean) {
    this.musicPaused = value;
    this.syncMusic();
  }
  setScene(value: typeof this.scene) {
    this.scene = value;
    this.syncMusic();
  }
  private syncMusic() {
    if (!this.context || !this.music || !this.musicGain) return;
    const play =
      this.active && this.musicOn && !this.musicPaused && !document.hidden;
    const stage =
      this.scene === "countdown" ? 0.18 : this.scene === "race" ? 0.65 : 1;
    const duck = Date.now() < this.duckUntil ? 0.2 : 1;
    this.musicGain.gain.setTargetAtTime(
      play ? this.musicLevel * stage * duck : 0,
      this.context.currentTime,
      0.18,
    );
    if (play) {
      void this.music.play().catch(() => {});
    } else this.music.pause();
  }
  private duckMusic(ms: number) {
    this.duckUntil = Math.max(this.duckUntil, Date.now() + ms);
    this.syncMusic();
    if (this.duckTimer) clearTimeout(this.duckTimer);
    this.duckTimer = setTimeout(() => {
      this.duckTimer = null;
      this.syncMusic();
    }, ms + 20);
  }

  private volume = 0.65;
  private buffers: Partial<Record<SampleName, AudioBuffer>> = {};
  private loading: Promise<void> | null = null;
  private loops: AudioBufferSourceNode[] = [];
  private cues = new Set<AudioBufferSourceNode>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  get enabled() {
    return this.active;
  }
  set enabled(value: boolean) {
    this.active = value;
    this.applyVolume();
    this.syncMusic();
  }
  setEnabled(value: boolean) {
    this.enabled = value;
  }
  setVolume(value: number) {
    this.volume = Math.max(0, Math.min(1, value));
    this.applyVolume();
  }
  private applyVolume() {
    if (this.context && this.master)
      this.master.gain.setTargetAtTime(
        this.active ? this.volume : 0,
        this.context.currentTime,
        0.035,
      );
  }
  unlock() {
    if (!this.context && typeof AudioContext !== "undefined") {
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = this.active ? this.volume : 0;
      this.master.connect(this.context.destination);
      this.music = new Audio("/audio/life-of-riley.mp3");
      this.music.loop = true;
      this.music.preload = "auto";
      this.music.hidden = true;
      this.music.dataset.role = "background-music";
      document.body.appendChild(this.music);
      this.musicGain = this.context.createGain();
      this.musicGain.gain.value = 0;
      this.musicGain.connect(this.context.destination);
      this.musicSource = this.context.createMediaElementSource(this.music);
      this.musicSource.connect(this.musicGain);
      document.addEventListener("visibilitychange", this.visibility);
      const context = this.context;
      this.loading = Promise.all(
        (["gallop", "crowd", "horn"] as const).map(async (name) => {
          try {
            const response = await fetch(`/audio/${name}.mp3`, {
              signal: AbortSignal.timeout(12000),
            });
            if (!response.ok) throw Error("Audio failed");
            const buffer = await context.decodeAudioData(
              await response.arrayBuffer(),
            );
            if (this.context === context) this.buffers[name] = buffer;
          } catch {
            /* Synthetic cues remain available if audio decoding is unsupported. */
          }
        }),
      ).then(() => {});
    }
    void this.context
      ?.resume()
      .then(() => this.syncMusic())
      .catch(() => {});
    this.syncMusic();
  }
  async ready() {
    this.unlock();
    await this.loading;
    return ["gallop", "crowd", "horn"].every(
      (n) => this.buffers[n as SampleName],
    );
  }
  tone(
    frequency: number,
    duration = 0.1,
    volume = 0.09,
    type: OscillatorType = "triangle",
  ) {
    if (!this.context || !this.master) return;
    const c = this.context,
      o = c.createOscillator(),
      g = c.createGain();
    o.type = type;
    o.frequency.value = frequency;
    g.gain.setValueAtTime(0.001, c.currentTime);
    g.gain.exponentialRampToValueAtTime(volume, c.currentTime + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);
    o.connect(g);
    g.connect(this.master);
    o.start();
    o.stop(c.currentTime + duration);
    o.onended = () => {
      o.disconnect();
      g.disconnect();
    };
  }
  private sample(
    name: SampleName,
    volume: number,
    loop = false,
    offset = 0,
    rate = 1,
    duration?: number,
  ) {
    if (!this.context || !this.master || !this.buffers[name]) return null;
    const c = this.context,
      s = c.createBufferSource(),
      g = c.createGain();
    s.buffer = this.buffers[name]!;
    s.loop = loop;
    s.playbackRate.value = rate;
    g.gain.value = volume;
    s.connect(g);
    g.connect(this.master);
    s.start(0, offset % s.buffer.duration, duration);
    if (!loop) this.cues.add(s);
    s.onended = () => {
      s.disconnect();
      g.disconnect();
      this.cues.delete(s);
    };
    return s;
  }
  race(time: number) {
    this.stopRace();
    const horse = this.sample("gallop", 0.85, true, 2 + time, 1.05);
    const crowd = this.sample("crowd", 0.14, true, time, 0.96);
    if (horse) this.loops.push(horse);
    if (crowd) this.loops.push(crowd);
  }
  stopRace() {
    this.loops.forEach((s) => {
      try {
        s.stop();
      } catch {
        /* Source has already ended. */
      }
    });
    this.loops = [];
  }
  pause() {
    this.stopRace();
    this.cues.forEach((s) => {
      try {
        s.stop();
      } catch {
        /* Source has already ended. */
      }
    });
    this.cues.clear();
    this.clearTimers();
  }
  horn() {
    this.duckMusic(1800);
    if (!this.sample("horn", 0.52, false, 0, 1, 1.35))
      this.tone(260, 0.65, 0.18, "sawtooth");
  }
  cheer(big = false) {
    this.sample(
      "crowd",
      big ? 0.325 : 0.16,
      false,
      big ? 2 : 5,
      1,
      big ? 8 : 2.5,
    );
  }
  boost() {
    this.tone(660, 0.08, 0.055);
    this.later(() => this.tone(990, 0.16, 0.065), 90);
  }
  finish() {
    this.duckMusic(2600);
    this.cheer(true);
    [523, 659, 784, 1047, 1319].forEach((f, i) =>
      this.later(() => {
        this.tone(f, 0.35, 0.1);
        this.tone(f / 2, 0.3, 0.05);
      }, i * 145),
    );
  }
  private later(fn: () => void, ms: number) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }
  private clearTimers() {
    this.timers.forEach(clearTimeout);
    this.timers.clear();
  }
  close() {
    this.pause();
    document.removeEventListener("visibilitychange", this.visibility);
    if (this.duckTimer) clearTimeout(this.duckTimer);
    this.duckTimer = null;
    this.music?.pause();
    this.music?.remove();
    this.music = null;
    this.musicSource?.disconnect();
    this.musicSource = null;
    this.musicGain?.disconnect();
    this.musicGain = null;
    void this.context?.close();
    this.context = null;
    this.master = null;
    this.buffers = {};
    this.loading = null;
  }
}
