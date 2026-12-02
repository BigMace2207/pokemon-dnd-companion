import { AnimatePresence, motion } from "framer-motion";
import { HERO_LINKS, type Country } from "./data";
import { WordReveal } from "./amicro/word-reveal";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

/** The hero panel: shown over the planet while the hero region (Cosmos) is selected in orbit. */
export default function Hero({ country, visible, screenshots, onLand }: { country: Country; visible: boolean; screenshots: string[]; onLand: () => void }) {
  const show = !!country.hero && visible;
  return (
    <div className="pf-hero-wrap">
      <AnimatePresence>
        {show && (
          <motion.section key="hero" className="pf-hero" aria-label="Cosmos D&D"
            initial={{ opacity: 0, y: 12, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.28, ease: EASE_OUT } }}
            exit={{ opacity: 0, y: 6, transition: { duration: 0.12, ease: EASE_OUT } }}>
            <img className="pf-hero-logo" src="/assets/portfolio/img/cosmos-logo.svg" alt="" width="64" height="64" />
            <p className="pf-hero-kicker">The project I'm proudest of</p>
            <h2 className="pf-hero-title">Cosmos <span>D&amp;D</span></h2>
            <WordReveal className="pf-hero-pitch" text={country.pitch ?? ""} duration={0.3} staggerDelay={0.012} />
            <div className="pf-hero-actions">
              <a className="pf-visit pf-hero-play" href={HERO_LINKS.play} target="_blank" rel="noopener noreferrer">Play it</a>
              <button type="button" className="pf-hero-source" onClick={onLand}>Explore it</button>
              <a className="pf-hero-source" href={HERO_LINKS.source} target="_blank" rel="noopener noreferrer">Source</a>
            </div>
            {screenshots.length > 0 && (
              <ul className="pf-hero-shots">
                {screenshots.slice(0, 3).map((src) => (
                  <li key={src}><img src={src} alt="A screen from Cosmos D&D" loading="lazy" /></li>
                ))}
              </ul>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
