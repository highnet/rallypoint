import type { ComponentProps, ReactNode } from "react";

type KanbanLaneLink = { id: string; label: string; count: number };

export function KanbanBoard({ label, lanes, children }: {
  label: string;
  lanes: KanbanLaneLink[];
  children: ReactNode;
}) {
  return (
    <div className="rp-kanban">
      <nav aria-label="Jump to lane" className="rp-kanban-nav">
        <ul>
          {lanes.map((lane) => (
            <li key={lane.id}>
              <a href={`#${lane.id}`}>{lane.label} <span>{lane.count}</span></a>
            </li>
          ))}
        </ul>
      </nav>
      <div aria-label={label} className="rp-kanban-viewport" role="region" tabIndex={0}>
        <div className="rp-kanban-columns">{children}</div>
      </div>
    </div>
  );
}

export function KanbanLane({ id, label, count, description, children }: KanbanLaneLink & {
  description?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-heading`} className="rp-kanban-lane" id={id} tabIndex={-1}>
      <header className="rp-kanban-lane-header">
        <h2 id={`${id}-heading`} title={description}>{label}</h2>
        <span className="rp-kanban-count">{count}</span>
      </header>
      {children}
    </section>
  );
}

// Adapted from the shadcn/ui Card, Input, and Button primitives. The Swarm
// registry uses scoped CSS so host applications do not need Tailwind aliases.
export function KanbanCard({ className, ...props }: ComponentProps<"li">) {
  return <li className={["rp-kanban-card", className].filter(Boolean).join(" ")} data-slot="card" {...props} />;
}

export function KanbanSearchInput({ className, type = "search", ...props }: ComponentProps<"input">) {
  return <input className={["rp-kanban-input", className].filter(Boolean).join(" ")} data-slot="input" type={type} {...props} />;
}

export function KanbanSearchButton({ className, type = "submit", ...props }: ComponentProps<"button">) {
  return <button className={["rp-kanban-button", className].filter(Boolean).join(" ")} data-slot="button" type={type} {...props} />;
}
