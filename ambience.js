'use strict';

function createFarmSoundscape() {
  const directory = 'assets/audio/';
  const scenes = ['mountain-meadow', 'flower-valley', 'waterfall-camp', 'rocky-pass'];
  const sound = { ambience: .76, bell: .44, locationFade: 1.15, muteFade: .12 };
  const sounds = new Map();
  let context, output, playing, pending;
  let enabled = false, camp = 0, revision = 0;
  let touchesUntilBell = 4, nextBellTime = 0;

  function load(name) {
    if (!sounds.has(name)) {
      const request = fetch(directory + name + '.mp3')
        .then(response => {
          if (!response.ok) throw new Error('Audio HTTP ' + response.status);
          return response.arrayBuffer();
        })
        .then(bytes => context.decodeAudioData(bytes))
        .catch(() => {
          sounds.delete(name);
          return null;
        });
      sounds.set(name, request);
    }
    return sounds.get(name);
  }

  function fade(param, amount, duration) {
    const now = context.currentTime;
    if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
    else {
      const level = param.value;
      param.cancelScheduledValues(now);
      param.setValueAtTime(level, now);
    }
    param.linearRampToValueAtTime(amount, now + duration);
  }

  function play(buffer, volume, loop, fadeIn = 0) {
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = loop;
    if (fadeIn) {
      gain.gain.setValueAtTime(0, context.currentTime);
      gain.gain.linearRampToValueAtTime(volume, context.currentTime + fadeIn);
    } else {
      gain.gain.value = volume;
    }
    source.connect(gain);
    gain.connect(output);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    source.start();
    return { source, gain };
  }

  function fadeOut(track, duration) {
    if (!track) return;
    fade(track.gain.gain, 0, duration);
    track.source.stop(context.currentTime + duration + .025);
  }

  async function reconcile() {
    if (!enabled || context?.state !== 'running' || playing?.camp === camp || pending === revision) return;
    const request = revision;
    pending = request;
    const buffer = await load(scenes[camp]);
    if (pending === request) pending = undefined;
    if (!buffer || request !== revision || !enabled || context.state !== 'running') return;
    const previous = playing;
    playing = { camp, ...play(buffer, sound.ambience, true, sound.locationFade) };
    fadeOut(previous, sound.locationFade);
  }

  function setScene(location, audible) {
    const nextCamp = scenes[location] ? location : 0;
    if (camp === nextCamp && enabled === audible) return;
    const changedAudible = enabled !== audible;
    camp = nextCamp;
    enabled = audible;
    revision++;
    if (output && changedAudible) fade(output.gain, enabled ? 1 : 0, sound.muteFade);
    if (enabled) reconcile();
    else {
      fadeOut(playing, sound.muteFade);
      playing = undefined;
    }
  }

  function activate() {
    if (!enabled) return null;
    try {
      if (!context) {
        const AudioEngine = window.AudioContext || window.webkitAudioContext;
        if (!AudioEngine) return null;
        context = new AudioEngine();
        output = context.createGain();
        output.connect(context.destination);
        context.addEventListener('statechange', reconcile);
      }
      if (context.state === 'running') reconcile();
      else context.resume().then(reconcile).catch(() => {});
      return output;
    } catch {
      return null;
    }
  }

  async function noteTap() {
    if (!enabled || context?.state !== 'running') return;
    touchesUntilBell = Math.max(0, touchesUntilBell - 1);
    if (touchesUntilBell || context.currentTime < nextBellTime) return;
    touchesUntilBell = 18 + Math.floor(Math.random() * 14);
    nextBellTime = context.currentTime + 22 + Math.random() * 12;
    const request = revision;
    const buffer = await load('goat-bell');
    if (buffer && enabled && request === revision && context.state === 'running') {
      play(buffer, sound.bell, false);
    }
  }

  return { setScene, activate, noteTap };
}
