import { Button } from "@surfaces-ui/components";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { saveFile, savedText } from "../desktop.js";
import { Stage } from "../scene/stage.js";
import { type Story, shotStarts, storyDuration } from "../story/schema.js";

export interface Playhead {
  time: number;
}

/**
 * The stage and its transport: play, pause, scrub, jump to a shot, take a still, record the whole story as a video.
 * Time lives here (it changes every frame); the rest of the app reads it through `playhead` when it needs it.
 */
export interface StageSeek {
  time: number;
  /** A new value moves the stage; 0 never does. */
  nonce: number;
  /** Play from there. */
  play?: boolean;
}

export function StagePanel({ story, playhead, seek, onShot, overlay }: { story: Story; playhead: Playhead; seek: StageSeek; onShot?: (index: number) => void; overlay?: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | undefined>(undefined);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [caption, setCaption] = useState("");
  const [banner, setBanner] = useState<{ text: string; tone: string; key: string } | undefined>();
  const [shotIndex, setShotIndex] = useState(0);
  const [failed, setFailed] = useState<string | undefined>();
  const [saved, setSaved] = useState<string | undefined>();
  const keep = (blob: Blob, name: string) =>
    saveFile(blob, name).then(
      (where) => setSaved(savedText(where, name)),
      (e: Error) => setSaved(`Not saved: ${e.message}`),
    );
  const timeRef = useRef(0);
  const shown = useRef(-1);
  useEffect(() => {
    if (shotIndex !== shown.current) {
      shown.current = shotIndex;
      onShot?.(shotIndex);
    }
  }, [shotIndex, onShot]);
  const total = storyDuration(story);
  const starts = shotStarts(story);

  const drawAt = (t: number) => {
    timeRef.current = t;
    playhead.time = t;
    const frame = stage.current?.draw(t);
    if (frame) {
      setCaption(frame.caption);
      setShotIndex(frame.shotIndex);
      const b = frame.effects.find((e) => e.effect.kind === "banner" && e.effect.text);
      const key = b ? `${frame.shotIndex}:${b.effect.text}` : "";
      // Only when it changes: a new object every frame would draw the page again every frame.
      setBanner((was) => (b ? (was?.key === key ? was : { text: b.effect.text!, tone: b.effect.tone, key }) : undefined));
    }
    setTime(t);
  };

  useEffect(() => {
    if (!canvas.current) return;
    try {
      stage.current = new Stage(canvas.current);
    } catch (error) {
      setFailed(`This browser could not start 3D drawing (${(error as Error).message}).`);
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      stage.current?.resize(entry.contentRect.width, entry.contentRect.height);
      stage.current?.draw(timeRef.current);
    });
    if (box.current) observer.observe(box.current);
    return () => {
      observer.disconnect();
      stage.current?.dispose();
      stage.current = undefined;
    };
  }, []);

  useEffect(() => {
    stage.current?.show(story);
    drawAt(Math.min(timeRef.current, Math.max(0, total - 0.001)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story]);

  useEffect(() => {
    if (seek.nonce > 0) {
      setPlaying(false);
      drawAt(seek.time);
      if (seek.play) setPlaying(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seek]);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function loop(now) {
      const next = timeRef.current + (now - last) / 1000;
      last = now;
      if (next >= total) {
        drawAt(total - 0.001);
        setPlaying(false);
        return;
      }
      drawAt(next);
      frame = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, total]);

  const play = () => {
    if (timeRef.current >= total - 0.05) drawAt(0);
    setPlaying(true);
  };

  const still = () => {
    canvas.current?.toBlob((blob) => {
      if (blob) void keep(blob, `${fileName(story.title)}-${time.toFixed(1)}s.png`);
    }, "image/png");
  };

  const record = () => {
    const el = canvas.current;
    if (!el || typeof MediaRecorder === "undefined") return;
    const stream = el.captureStream(30);
    const type = ["video/webm;codecs=vp9", "video/webm", "video/mp4"].find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
    const recorder = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 6_000_000 } : undefined);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      setRecording(false);
      const blob = new Blob(chunks, { type: recorder.mimeType });
      void keep(blob, `${fileName(story.title)}.${recorder.mimeType.includes("mp4") ? "mp4" : "webm"}`);
    };
    setRecording(true);
    drawAt(0);
    recorder.start();
    setPlaying(true);
    const stopWhenDone = setInterval(() => {
      if (timeRef.current >= total - 0.01) {
        clearInterval(stopWhenDone);
        setTimeout(() => recorder.stop(), 300);
      }
    }, 100);
  };

  return (
    <div className="dio-stage">
      <div className="dio-viewport" ref={box}>
        <canvas ref={canvas} aria-label={`The stage: ${story.title}, shot ${shotIndex + 1} of ${story.shots.length}, ${story.shots[shotIndex]?.title ?? ""}`} role="img" />
        {failed ? <p className="dio-failed">{failed}</p> : null}
        {banner ? (
          <p key={banner.key} className="dio-banner" data-tone={banner.tone} role="status">
            {banner.text}
          </p>
        ) : null}
        {overlay}
        {caption ? <p className="dio-caption" aria-live="polite">{caption}</p> : null}
        <span className="dio-shot-tag">
          {shotIndex + 1}/{story.shots.length} · {story.shots[shotIndex]?.title}
        </span>
      </div>
      <div className="dio-transport">
        <Button variant="primary" size="sm" onClick={() => (playing ? setPlaying(false) : play())} disabled={recording}>
          {playing ? "Pause" : "Play"}
        </Button>
        <input
          className="dio-scrub"
          type="range"
          min={0}
          max={total}
          step={0.01}
          value={time}
          aria-label="Time in the story"
          aria-valuetext={`${time.toFixed(1)} of ${total.toFixed(1)} seconds`}
          onChange={(e) => {
            setPlaying(false);
            drawAt(Number(e.target.value));
          }}
        />
        <span className="dio-time">
          {time.toFixed(1)} / {total.toFixed(1)}s
        </span>
        <Button size="sm" variant="quiet" onClick={still}>
          Still
        </Button>
        <Button size="sm" variant="quiet" onClick={record} busy={recording} disabled={recording || typeof MediaRecorder === "undefined"}>
          {recording ? "Recording" : "Record video"}
        </Button>
      </div>
      {saved ? <p className="dio-muted dio-saved" role="status">{saved}</p> : null}
      <ol className="dio-shots" aria-label="Shots">
        {story.shots.map((shot, i) => (
          <li key={shot.id} style={{ flexGrow: shot.duration }}>
            <button type="button" aria-current={i === shotIndex ? "true" : undefined} onClick={() => { setPlaying(false); drawAt(starts[i]! + 0.001); }} title={shot.caption || shot.title}>
              <span>{i + 1}</span> {shot.title}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

export const fileName = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "diorama";
