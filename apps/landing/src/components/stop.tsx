/** The places of the page where a link can arrive. Where each one is: styles/stops.css. */
export type StopName =
  | "inicio"
  | "hoy"
  | "vez"
  | "app"
  | "gestion"
  | "chat-1"
  | "chat-2"
  | "chat-3"
  | "claves"
  | "final";

export function Stop({ name }: { name: StopName }) {
  return <span id={name} className="stop" tabIndex={-1} />;
}
