import { End, Footer } from "../components/end";
import { Hero } from "../components/hero";
import { Journey } from "../components/journey";
import { Keys } from "../components/keys";
import { Messages } from "../components/messages";
import { Pile } from "../components/pile";
import { Run } from "../components/run";
import { WayDefs } from "../components/way";

export default function HomePage() {
  return (
    <div className="page">
      <WayDefs />
      <main>
        <Hero />
        <Pile />
        <div className="story">
          <Run />
          <Messages />
        </div>
        <Keys />
        <End />
      </main>
      <Footer />
      <Journey />
    </div>
  );
}
