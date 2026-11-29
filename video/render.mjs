#!/usr/bin/env node
// Renders video/film.html to an MP4: headless Chrome steps the timeline frame by
// frame (window.seek), frames go straight into ffmpeg, then the voice-over and
// locally synthesised sound effects are mixed in.
//
//   node video/render.mjs                      → video/out/repairwise-launch.mp4
//   node video/render.mjs --stills 1,5.2,30    → PNG stills to video/out/stills/ for checking
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './cdp.mjs';

const DIR = import.meta.dirname;
const OUT = resolve(DIR, 'out');
const args = process.argv.slice(2);
const stillsArg = args.includes('--stills') ? args[args.indexOf('--stills') + 1] : null;
mkdirSync(OUT, { recursive: true });

function run(cmd, cmdArgs, { input } = {}) {
  return new Promise((ok, fail) => {
    const p = spawn(cmd, cmdArgs, { stdio: [input ? 'pipe' : 'ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('exit', (code) => (code === 0 ? ok() : fail(new Error(`${cmd} exited ${code}\n${err.slice(-2000)}`))));
    if (input) input(p.stdin);
  });
}

const page = await launch({ width: 1920, height: 1080 });
await page.goto(pathToFileURL(resolve(DIR, 'film.html')).href);
await page.eval(`Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]).then(() => true)`);
const film = await page.eval('window.FILM');
const tempo = await page.eval('window.TIMING.voTempo || 1');

if (stillsArg) {
  mkdirSync(resolve(OUT, 'stills'), { recursive: true });
  for (const t of stillsArg.split(',').map(Number)) {
    const id = await page.eval(`window.seek(${t})`);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    const file = resolve(OUT, 'stills', `t${t.toFixed(2)}-${id}.png`);
    writeFileSync(file, Buffer.from(data, 'base64'));
    console.log(`✓ ${file}`);
  }
  await page.close();
  process.exit(0);
}

// ---------- 1. picture ----------
const frames = Math.round(film.duration * film.fps);
const silent = resolve(OUT, 'picture.mp4');
console.log(`Rendering ${frames} frames (${film.duration}s at ${film.fps} fps)…`);
const started = Date.now();
await run('ffmpeg', [
  '-y', '-loglevel', 'error',
  '-f', 'image2pipe', '-framerate', String(film.fps), '-c:v', 'mjpeg', '-i', '-',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
  silent,
], {
  input: async (stdin) => {
    for (let i = 0; i < frames; i++) {
      await page.eval(`window.seek(${i / film.fps})`);
      const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 94 });
      if (!stdin.write(Buffer.from(data, 'base64'))) await new Promise((r) => stdin.once('drain', r));
      if (i % 150 === 0) console.log(`  frame ${i}/${frames}`);
    }
    stdin.end();
  },
});
await page.close();
console.log(`✓ picture in ${((Date.now() - started) / 1000).toFixed(0)}s`);

// ---------- 2. sound effects, synthesised with ffmpeg ----------
const SFX = {
  click: `aevalsrc='0.7*sin(2*PI*2600*t)*exp(-70*t)+0.4*sin(2*PI*900*t)*exp(-50*t)':d=0.09`,
  pop: `aevalsrc='0.55*sin(2*PI*(420*t+1100*t*t))*exp(-22*t)':d=0.18`,
  tick: `aevalsrc='0.45*sin(2*PI*1900*t)*exp(-95*t)':d=0.06`,
  whoosh: `anoisesrc=d=0.55:c=pink:a=0.6,bandpass=f=900:w=1400,afade=t=in:d=0.3,afade=t=out:st=0.3:d=0.25`,
  crack: `anoisesrc=d=0.4:c=white:a=0.9,highpass=f=1800,afade=t=out:st=0.01:d=0.38[n];aevalsrc='0.9*sin(2*PI*85*t)*exp(-11*t)':d=0.4[l];[n][l]amix=inputs=2:normalize=0`,
  sweep: `aevalsrc='0.3*sin(2*PI*(280*t+700*t*t))*(1-exp(-10*t))*exp(-2.2*t)':d=0.8`,
  chime: `aevalsrc='0.32*(sin(2*PI*880*t)+0.6*sin(2*PI*1318.5*t)+0.3*sin(2*PI*1760*t))*exp(-3.5*t)':d=1.4`,
  resolve: `aevalsrc='0.2*(sin(2*PI*261.6*t)+sin(2*PI*329.6*t)+sin(2*PI*392*t)+0.6*sin(2*PI*523.3*t)+0.3*sin(2*PI*130.8*t))*(1-exp(-25*t))*exp(-1.1*t)':d=3`,
};
const sfxDir = resolve(OUT, 'sfx');
mkdirSync(sfxDir, { recursive: true });
for (const [name, graph] of Object.entries(SFX)) {
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-filter_complex', `${graph},aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo`, resolve(sfxDir, `${name}.wav`)]);
}
writeFileSync(resolve(OUT, 'cues.json'), JSON.stringify(film.cues, null, 2));

// ---------- 3. mix: voice-over (sped up) + cues ----------
const vo = resolve(DIR, 'assets/voiceover.mp3');
if (!existsSync(vo)) throw new Error('video/assets/voiceover.mp3 is missing');
const inputs = ['-i', vo];
const chains = [`[0:a]atempo=${tempo},aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=1.0[vo]`];
film.cues.forEach((cue, i) => {
  inputs.push('-i', resolve(sfxDir, `${cue.sfx}.wav`));
  const ms = Math.max(0, Math.round(cue.t * 1000));
  chains.push(`[${i + 1}:a]adelay=${ms}|${ms},volume=${(cue.gain * 0.32).toFixed(3)}[c${i}]`);
});
const mixInputs = ['[vo]', ...film.cues.map((_, i) => `[c${i}]`)].join('');
const filter = [
  ...chains,
  `${mixInputs}amix=inputs=${film.cues.length + 1}:normalize=0:duration=longest,apad,atrim=0:${film.duration},afade=t=out:st=${(film.duration - 0.8).toFixed(2)}:d=0.8,loudnorm=I=-16:TP=-1.5:LRA=11[mix]`,
].join(';');
const audio = resolve(OUT, 'audio.m4a');
await run('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', filter, '-map', '[mix]', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', audio]);

// ---------- 4. mux ----------
const final = resolve(OUT, 'repairwise-launch.mp4');
await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', silent, '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'copy', '-shortest', '-movflags', '+faststart', final]);
console.log(`✓ ${final}`);
