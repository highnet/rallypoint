"use client";

import { Play } from "lucide-react";
import { useState } from "react";

import styles from "./swarm-demo-player.module.css";

const cuts = [
  { name: "Quick look", duration: "1:09", id: "V0298m5CNigKzgoH3pqdCgxDtyYgucn02VD00ybgYmug9k" },
  { name: "Full walkthrough", duration: "4:22", id: "zOMjSfoKW2luzlgvTF02s1V3EvbVTRnugx9rrO02m01PWQ" },
] as const;

export function SwarmDemoPlayer() {
  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState(false);
  const cut = cuts[selected];
  const player = `https://player.mux.com/${cut.id}`;

  return (
    <div className={styles.demo} id="watch">
      <div className={styles.header}>
        <h3>Watch Swarm Arena</h3>
        <div className={styles.cuts} role="group" aria-label="Video length">
          {cuts.map(({ name, duration }, index) => (
            <button
              key={name}
              type="button"
              aria-pressed={index === selected}
              onClick={() => {
                if (index === selected) return;
                setSelected(index);
                setOpen(false);
              }}
            >
              {name} <span>{duration}</span>
            </button>
          ))}
        </div>
      </div>
      <div className={styles.screen}>
        {open ? (
          <iframe
            title={`Rallypoint Swarm · ${cut.name}`}
            src={`${player}?autoplay=true`}
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            ref={(frame) => { frame?.focus(); }}
          />
        ) : (
          <button className={styles.play} type="button" onClick={() => setOpen(true)}>
            <span
              className={styles.poster}
              style={{ backgroundImage: `url(https://image.mux.com/${cut.id}/thumbnail.webp?time=9&width=1280)` }}
              aria-hidden="true"
            />
            <span className={styles.playLabel}>
              <Play size={19} aria-hidden="true" />
              Play {cut.name.toLowerCase()} <span>{cut.duration}</span>
            </span>
          </button>
        )}
      </div>
      <a className={styles.external} href={player}>Open video on Mux</a>
    </div>
  );
}
