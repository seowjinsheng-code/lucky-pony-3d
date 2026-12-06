import test from "node:test";
import assert from "node:assert/strict";
import { Sound } from "../app/game/sound.ts";

test("one music player survives scene changes, ducks cues and honors independent mute/pause", async (t) => {
  const previous = {
    Audio: globalThis.Audio,
    AudioContext: globalThis.AudioContext,
    document: globalThis.document,
    fetch: globalThis.fetch,
  };
  const audio = [],
    gains = [],
    listeners = new Map();
  class Node {
    connect() {}
    disconnect() {}
    start() {}
    stop() {}
  }
  class Context {
    currentTime = 0;
    destination = {};
    resume() {
      return Promise.resolve();
    }
    close() {
      return Promise.resolve();
    }
    createGain() {
      const g = new Node();
      g.gain = {
        value: 0,
        setTargetAtTime(v) {
          this.value = v;
        },
      };
      gains.push(g);
      return g;
    }
    createMediaElementSource() {
      return new Node();
    }
    createBufferSource() {
      const n = new Node();
      n.playbackRate = { value: 1 };
      return n;
    }
    decodeAudioData() {
      return Promise.resolve({ duration: 60 });
    }
  }
  globalThis.AudioContext = Context;
  globalThis.Audio = class {
    paused = true;
    dataset = {};
    currentTime = 0;
    constructor(src) {
      this.src = src;
      audio.push(this);
    }
    play() {
      this.paused = false;
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
    }
    remove() {
      this.removed = true;
    }
  };
  globalThis.document = {
    hidden: false,
    body: { appendChild() {} },
    addEventListener(k, f) {
      listeners.set(k, f);
    },
    removeEventListener(k) {
      listeners.delete(k);
    },
  };
  globalThis.fetch = async () => ({
    ok: true,
    arrayBuffer: async () => new ArrayBuffer(4),
  });
  const sound = new Sound();
  t.after(() => {
    sound.close();
    Object.assign(globalThis, previous);
  });
  assert.equal(await sound.ready(), true);
  sound.unlock();
  sound.setScene("draw");
  sound.setScene("race");
  assert.equal(audio.length, 1);
  assert.equal(audio[0].paused, false);
  const musicGain = gains[1];
  const raceVolume = musicGain.gain.value;
  sound.setVolume(0.02);
  assert.equal(musicGain.gain.value, raceVolume);
  sound.horn();
  assert.ok(musicGain.gain.value < raceVolume * 0.3);
  sound.setMusicEnabled(false);
  assert.equal(audio[0].paused, true);
  assert.equal(sound.enabled, true);
  sound.setMusicEnabled(true);
  assert.equal(audio[0].paused, false);
  audio[0].currentTime = 17;
  sound.setMusicPaused(true);
  sound.setScene("results");
  assert.equal(audio[0].paused, true);
  sound.setMusicPaused(false);
  assert.equal(audio[0].currentTime, 17);
  globalThis.document.hidden = true;
  listeners.get("visibilitychange")();
  assert.equal(audio[0].paused, true);
  globalThis.document.hidden = false;
  listeners.get("visibilitychange")();
  assert.equal(audio[0].paused, false);
  sound.setEnabled(false);
  assert.equal(audio[0].paused, true);
  assert.equal(musicGain.gain.value, 0);
  sound.close();
  assert.equal(audio[0].removed, true);
  assert.equal(listeners.size, 0);
});
