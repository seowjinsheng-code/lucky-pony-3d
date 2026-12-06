import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Person, readPhoto } from "./model";
import { Modal } from "./Modal";
import Scene3D, { FrameState } from "./Scene3D";
type Mask = "head" | "original";
export function PortraitEditor({
  person,
  onSave,
  onClose,
}: {
  person: Person;
  onSave: (p: Person) => void;
  onClose: () => void;
}) {
  const [source, setSource] = useState(person.source || person.photo || "");
  const [name, setName] = useState(person.name);
  const [zoom, setZoom] = useState(1),
    [x, setX] = useState(0),
    [y, setY] = useState(0);
  const [mask, setMask] = useState<Mask>(person.cutout ? "original" : "head");
  const [brush, setBrush] = useState(false),
    [size, setSize] = useState(18);
  const [preview, setPreview] = useState(person.photo),
    [error, setError] = useState("");
  const [stablePreview, setStablePreview] = useState(person.photo);
  useEffect(() => {
    const timer = setTimeout(() => setStablePreview(preview), 240);
    return () => clearTimeout(timer);
  }, [preview]);
  const canvas = useRef<HTMLCanvasElement>(null),
    original = useRef<HTMLImageElement | null>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(
    null,
  );
  const undo = useRef<ImageData[]>([]);
  const frame = useRef<FrameState>({
    time: 0,
    progress: [0],
    speeds: [40],
    running: true,
    finishes: [null],
  });
  const people = useMemo(
    () => [{ ...person, name, photo: stablePreview, cutout: true }],
    [person, name, stablePreview],
  );
  const sync = () => {
    if (canvas.current) setPreview(canvas.current.toDataURL("image/png"));
  };
  useEffect(() => {
    let alive = true;
    original.current = null;
    if (!source) return;
    const image = new Image();
    image.onload = () => {
      if (alive) {
        original.current = image;
        paint();
      }
    };
    image.src = source;
    return () => {
      alive = false;
    };
    // Source changes intentionally reset the canvas; transforms are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);
  function paint() {
    const c = canvas.current,
      image = original.current;
    if (!c || !image) return;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, 320, 400);
    ctx.save();
    if (mask === "head") {
      ctx.beginPath();
      ctx.moveTo(160, 15);
      ctx.bezierCurveTo(45, 10, 42, 115, 55, 180);
      ctx.bezierCurveTo(23, 169, 29, 246, 63, 247);
      ctx.bezierCurveTo(78, 303, 104, 318, 128, 331);
      ctx.lineTo(126, 374);
      ctx.quadraticCurveTo(160, 397, 194, 374);
      ctx.lineTo(192, 331);
      ctx.bezierCurveTo(224, 311, 248, 294, 257, 247);
      ctx.bezierCurveTo(292, 247, 296, 170, 266, 180);
      ctx.bezierCurveTo(279, 105, 273, 12, 160, 15);
      ctx.closePath();
      ctx.clip();
    }
    const s = Math.max(320 / image.width, 400 / image.height) * zoom;
    ctx.drawImage(
      image,
      (320 - image.width * s) / 2 + x,
      (400 - image.height * s) / 2 + y,
      image.width * s,
      image.height * s,
    );
    ctx.restore();
    undo.current = [];
    sync();
  }
  useEffect(() => {
    paint();
  }, [zoom, x, y, mask]); // eslint-disable-line react-hooks/exhaustive-deps
  const erase = (e: PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget,
      rect = c.getBoundingClientRect(),
      ctx = c.getContext("2d")!;
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(
      ((e.clientX - rect.left) * 320) / rect.width,
      ((e.clientY - rect.top) * 400) / rect.height,
      size,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();
  };
  return (
    <Modal title="Rider portrait" onClose={onClose} wide>
      <div className="editor-grid">
        <div>
          <div className="portrait-canvas">
            <canvas
              ref={canvas}
              width={320}
              height={400}
              aria-label="Portrait crop area, drag to reposition"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { x: e.clientX, y: e.clientY, ox: x, oy: y };
                if (brush) {
                  undo.current.push(
                    e.currentTarget
                      .getContext("2d")!
                      .getImageData(0, 0, 320, 400),
                  );
                  if (undo.current.length > 12) undo.current.shift();
                  erase(e);
                }
              }}
              onPointerMove={(e) => {
                if (!drag.current) return;
                if (brush) erase(e);
                else {
                  const r = e.currentTarget.getBoundingClientRect();
                  setX(
                    drag.current.ox +
                      ((e.clientX - drag.current.x) * 320) / r.width,
                  );
                  setY(
                    drag.current.oy +
                      ((e.clientY - drag.current.y) * 400) / r.height,
                  );
                }
              }}
              onPointerUp={() => {
                drag.current = null;
                sync();
              }}
              onPointerCancel={() => {
                drag.current = null;
                sync();
              }}
            />
            {!source && (
              <span>
                Upload a clear front-facing photo
                <br />
                or a cut-out portrait with a transparent background
              </span>
            )}
          </div>
          <label className="button outline upload-button">
            Choose photo
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f)
                  try {
                    setSource(await readPhoto(f));
                    setZoom(1);
                    setX(0);
                    setY(0);
                    setMask(f.type === "image/png" ? "original" : "head");
                    setError("");
                  } catch (err) {
                    setError(String(err));
                  }
              }}
            />
          </label>
        </div>
        <div className="editor-controls">
          <label>
            Rider name
            <input
              value={name}
              maxLength={30}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter a name"
            />
          </label>
          <div className="segmented">
            <button
              className={mask === "head" ? "selected" : ""}
              onClick={() => setMask("head")}
            >
              Head outline
            </button>
            <button
              className={mask === "original" ? "selected" : ""}
              onClick={() => setMask("original")}
            >
              Keep transparent edges
            </button>
          </div>
          <p className="muted">
            Put the eyes in the upper half and line the chin up with the neck.
            After cropping to the outline, use the eraser to clean the
            background; the face itself is never redrawn.
          </p>
          <label>
            Zoom{" "}
            <input
              type="range"
              min=".5"
              max="8"
              step=".01"
              value={zoom}
              onChange={(e) => setZoom(+e.target.value)}
            />
          </label>
          <label>
            Horizontal{" "}
            <input
              type="range"
              min="-240"
              max="240"
              value={x}
              onChange={(e) => setX(+e.target.value)}
            />
          </label>
          <label>
            Vertical{" "}
            <input
              type="range"
              min="-300"
              max="300"
              value={y}
              onChange={(e) => setY(+e.target.value)}
            />
          </label>
          <div className="row">
            <button
              className={`button small ${brush ? "primary" : "outline"}`}
              onClick={() => setBrush(!brush)}
            >
              {brush ? "✓ Eraser" : "Clean edges"}
            </button>
            <button
              className="button small outline"
              onClick={() => {
                const last = undo.current.pop();
                if (last) {
                  canvas.current?.getContext("2d")?.putImageData(last, 0, 0);
                  sync();
                }
              }}
            >
              Undo erase
            </button>
            <button className="text-button" onClick={paint}>
              Reset edges
            </button>
          </div>
          {brush && (
            <label>
              Eraser size
              <input
                type="range"
                min="3"
                max="40"
                value={size}
                onChange={(e) => setSize(+e.target.value)}
              />
            </label>
          )}
          <div className="editor-preview">
            <span className="eyebrow">Live 3D preview</span>
            <Scene3D people={people} frame={frame} showroom />
          </div>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </div>
      </div>
      <footer className="modal-footer">
        <span className="muted">
          Photos stay in this browser and are included in roster backups.
        </span>
        <button
          className="button primary"
          disabled={!name.trim()}
          onClick={() =>
            onSave({
              ...person,
              name: name.trim(),
              source,
              photo: preview,
              cutout: Boolean(preview),
            })
          }
        >
          Save rider
        </button>
      </footer>
    </Modal>
  );
}
