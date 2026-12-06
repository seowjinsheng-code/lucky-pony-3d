import { COLORS, Person } from "./model";
import type { CSSProperties } from "react";

export function Face({
  person,
  className = "",
}: {
  person: Person;
  className?: string;
}) {
  return (
    <span className={`face ${person.cutout ? "cutout" : ""} ${className}`}>
      {person.photo ? (
        <img src={person.photo} alt={person.name} draggable={false} />
      ) : (
        <span className="initial">{person.name.slice(0, 1) || "?"}</span>
      )}
    </span>
  );
}
export function Pony({
  person,
  lane = 0,
  running = false,
}: {
  person: Person;
  lane?: number;
  running?: boolean;
}) {
  return (
    <div
      className={`pony ${running ? "galloping" : ""}`}
      style={
        {
          "--silk": COLORS[lane % 6],
          "--phase": `${-lane * 0.117}s`,
        } as CSSProperties
      }
      aria-label={`${person.name || "Rider"}'s horse`}
    >
      <div className="pony-shadow" />
      <div className="pony-bounce">
        <div className="sprite rear-leg far-leg" />
        <div className="sprite front-leg far-leg" />
        <div className="sprite pony-tail" />
        <div className="sprite pony-body" />
        <div className="sprite pony-mane" />
        <div className="sprite rear-leg near-leg" />
        <div className="sprite front-leg near-leg" />
        <div className="rider-bounce">
          <div className="sprite rider-body" />
          <Face person={person} className="rider-head" />
        </div>
        <span className="saddle-number">{lane + 1}</span>
      </div>
      <div className="dust">
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}
