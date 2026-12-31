// Turns what a browser recorded into an MP4 that any app plays. Browsers write it in fragments, as if it were a live
// stream, and some chat apps refuse those. This is the only file that needs mediabunny, which is large, so it is
// loaded when somebody makes a video.

import { BlobSource, BufferTarget, Conversion, type ConversionOptions, EncodedAudioPacketSource, EncodedPacketSink, EncodedVideoPacketSource, Input, MP4, Mp4OutputFormat, Output, Quality } from 'mediabunny';
import { SOUND } from './film.ts';

/** Megabytes that no video should have, and what to aim for if one does. */
const MOST = 30, AIM = 24;
/** Seconds to look for the cue before and after the moment it should come. */
const EARLY = 0.15, LATE = 0.35;

const read = (file: Blob) => new Input({ source: new BlobSource(file), formats: [MP4] });
/** A normal file, with its index first. */
const write = () => new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });

async function convert(file: Blob, how: Omit<ConversionOptions, 'input' | 'output'>) {
  const input = read(file), output = write();
  try {
    await (await Conversion.init({ input, output, showWarnings: false, ...how })).execute();
    return output.target.buffer!;
  } finally {
    input.dispose();
  }
}

/**
 * Seconds that the sound is behind the picture. The two are recorded by different parts of the browser, and an encoder
 * puts some silence in front of the sound, how much depends on the device. So the game plays one short sound before
 * the song, at a time it knows, `cue`: here is where it ended up.
 */
async function lateness(raw: Blob, cue: number) {
  const start = await convert(raw, { video: { discard: true }, trim: { start: 0, end: cue + LATE + 0.2 } });
  const sound = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(start), x = sound.getChannelData(0);
  const from = Math.max(0, Math.round((cue - EARLY) * sound.sampleRate)), part = x.subarray(from, Math.round((cue + LATE) * sound.sampleRate));
  const loud = part.reduce((m, v) => Math.max(m, Math.abs(v)), 0), at = part.findIndex((v) => Math.abs(v) > loud * 0.25);
  return loud > 0.01 ? (from + at) / sound.sampleRate - cue : 0;
}

/** The same pictures and sound, not encoded again. The sound moves forward by `late` seconds, as near as its packets of 20 ms allow. */
async function rewrite(raw: Blob, late: number) {
  const input = read(raw), output = write();
  try {
    const [video, audio] = [await input.getPrimaryVideoTrack(), await input.getPrimaryAudioTrack()];
    if (!video || !audio) throw new Error('The recording is not complete');
    const pictures = new EncodedVideoPacketSource((await video.getCodec())!), sounds = new EncodedAudioPacketSource((await audio.getCodec())!);
    output.addVideoTrack(pictures);
    output.addAudioTrack(sounds);
    await output.start();
    const [seen, heard] = [video, audio].map((track) => new EncodedPacketSink(track).packets());
    const look = { decoderConfig: (await video.getDecoderConfig())! }, tone = { decoderConfig: (await audio.getDecoderConfig())! };
    let v = (await seen.next()).value, a = (await heard.next()).value, cut = 0;
    while (a && cut + a.duration / 2 < late) {
      cut += a.duration;
      a = (await heard.next()).value;
    }
    // Side by side, so that a player finds both in the same place of the file.
    while (v || a) {
      if (v && (!a || v.timestamp <= a.timestamp - cut)) {
        await pictures.add(v, look);
        v = (await seen.next()).value;
      } else if (a) {
        await sounds.add(a.clone({ timestamp: a.timestamp - cut }), tone);
        a = (await heard.next()).value;
      }
    }
    await output.finalize();
    return output.target.buffer!;
  } finally {
    input.dispose();
  }
}

/** `cue`: when the short sound at the start should come, in seconds of the video. */
export async function tidy(raw: Blob, seconds: number, cue: number) {
  const mp4 = (data: ArrayBuffer) => new Blob([data], { type: 'video/mp4' });
  const file = mp4(await rewrite(raw, await lateness(raw, cue).catch(() => 0)));
  if (file.size <= MOST * 1e6 || !('VideoEncoder' in globalThis)) return file;
  const quality = new Quality({ bitrate: Math.round((AIM * 8e6) / seconds - SOUND) });
  // Too large is better than none at all.
  return convert(file, { video: { codec: 'avc', quality, forceTranscode: true } }).then(mp4, () => file);
}
