import { useEffect, useState } from "react";
import { PiMusicNotes, PiX } from "react-icons/pi";
import { ambient, armAmbient } from "../lib/ambient";

const DISMISSED = "sound-banner-off";
/** How long the banner stays up before it slides away on its own. */
const SHOW_FOR = 10_000;

const wasDismissed = () => {
  try {
    return sessionStorage.getItem(DISMISSED) === "1";
  } catch {
    return false;
  }
};

/**
 * A strip across the top of the page, the kind shops use for an offer,
 * telling visitors the site has music. Browsers keep sound off until the
 * first click or tap, so it says where to press: anywhere. It slides away
 * the moment the music starts, after ten seconds regardless, or when
 * closed. Closing it does not mute anything.
 */
const SoundBanner = () => {
  const [waiting, setWaiting] = useState(ambient.isWaiting);
  const [closed, setClosed] = useState(wasDismissed);
  // A beat after load, so it arrives rather than flashing in with the page.
  const [due, setDue] = useState(false);

  useEffect(() => {
    // Safe to call twice; the sound button arms it too, and whichever
    // mounts first must have it armed before asking whether it is waiting.
    armAmbient();
    setWaiting(ambient.isWaiting());
    const timer = window.setTimeout(() => setDue(true), 900);
    const off = ambient.subscribe(() => setWaiting(ambient.isWaiting()));
    return () => {
      window.clearTimeout(timer);
      off();
    };
  }, []);

  const verb = window.matchMedia("(pointer: coarse)").matches ? "Tap" : "Click";
  const shown = waiting && due && !closed;

  // Gone after ten seconds on screen, whether or not anyone clicked.
  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(() => setClosed(true), SHOW_FOR);
    return () => window.clearTimeout(timer);
  }, [shown]);

  return (
    <div className={`sound-banner${shown ? " is-shown" : ""}`} role="status" aria-hidden={!shown}>
      <PiMusicNotes aria-hidden="true" className="sound-banner-icon" />
      <p>
        <strong>This site has a soundtrack</strong>
        <span className="sound-banner-sep" aria-hidden="true"> · </span>
        <span>a piano piece I wrote. {verb} anywhere to hear it.</span>
      </p>
      <button
        type="button"
        // Marked like the sound button, so closing the banner is not the
        // click that starts the music.
        data-sound-toggle=""
        className="sound-banner-close"
        aria-label="Hide this message"
        tabIndex={shown ? 0 : -1}
        onClick={() => {
          setClosed(true);
          try {
            sessionStorage.setItem(DISMISSED, "1");
          } catch {
            /* private mode */
          }
        }}
      >
        <PiX aria-hidden="true" />
      </button>
    </div>
  );
};

export default SoundBanner;
