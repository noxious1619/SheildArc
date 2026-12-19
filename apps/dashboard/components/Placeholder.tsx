export function Placeholder({ title, task }: { title: string; task: string }) {
  return (
    <section>
      <h1 className="text-3xl font-semibold tracking-tight text-ink">{title}</h1>
      <p className="mt-2 text-ink/60">Filled in by Task {task}.</p>
    </section>
  );
}
