"use client";

import { Play } from "lucide-react";
import { useState } from "react";

import styles from "./swarm-demo-player.module.css";

const cuts = [
  { name: "Quick look", duration: "1:20", id: "oOgZ4fEDRjDkeGiLZ3400Rshk00R4koPpY6TfsUO4mWHk" },
  { name: "Full walkthrough", duration: "4:33", id: "ZDxhQdrxE101GbNlqvHhEo3xakCXX2RCfdlUYZpWuBmI" },
] as const;

export function SwarmDemoPlayer() {
  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState(false);
  const cut = cuts[selected];
  const player = `https://player.mux.com/${cut.id}`;

  return (
    <section className={styles.demo} id="watch" aria-labelledby="swarm-demo-title">
      <div className={styles.header}>
        <h3 id="swarm-demo-title">Watch Rallypoint Swarm in action</h3>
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
              style={{ backgroundImage: `url(https://image.mux.com/${cut.id}/thumbnail.webp?time=0.5&width=1280)` }}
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
    </section>
  );
}
