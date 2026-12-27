import { useEffect, useState } from "react";
import { PiSpeakerHigh, PiSpeakerSlash } from "react-icons/pi";
import { ambient, armAmbient } from "../lib/ambient";


type Props = {
  /** dock: a round button in the desktop dock. bar: beside the phone burger. */
  variant: "dock" | "bar";
};

/**
 * Turns the background music on and off.
 *
 * Browsers hold the music back until the first click or tap, and scrolling
 * does not count, so a visitor who only scrolls would never hear it; the
 * banner along the top of the page (SoundBanner) invites that click.
 */
const SoundToggle = ({ variant }: Props) => {
  const [on, setOn] = useState(ambient.isPlaying);

  useEffect(() => {
    armAmbient();
    setOn(ambient.isPlaying());
    const off = ambient.subscribe(() => setOn(ambient.isPlaying()));
    return () => {
      off();
    };
  }, []);

  const label = on ? "Mute music" : "Play music";
  const Icon = on ? PiSpeakerHigh : PiSpeakerSlash;

  return (
    <button
      type="button"
      data-sound-toggle=""
      aria-label={label}
      aria-pressed={on}
      className={
        variant === "dock"
          ? `hero-dock-link hero-sound${on ? " is-on" : ""}`
          : "hero-sound-bar"
      }
      onClick={() => ambient.toggle()}
    >
      <Icon aria-hidden="true" />
    </button>
  );
};

export default SoundToggle;
