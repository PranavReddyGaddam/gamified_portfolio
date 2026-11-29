import { useEffect, useRef, useState } from "react";
import { sports, type Sport } from "../data/sports";
import DetailModal from "./DetailModal";
import PhotoSlider from "./PhotoSlider";
import { useCurtainReveal } from "./useCurtainReveal";

/**
 * Sports followed — four cards, each opening a detail modal.
 *
 * Unlike the other rows these are not grouped by year: the set barely
 * changes, so a year tab would be noise.
 */
const SportRow = ({ openId, onOpened }: {
  /** A sport the contents rail asked to open, by id. */
  openId?: string | null;
  /** Clears that request once it has been honoured. */
  onOpened?: () => void;
} = {}) => {
  const [open, setOpen] = useState<Sport | null>(null);
  // Photographs start folded away, so the story reads first; the slider
  // lays them back in. Reset for each sport opened.
  const [photos, setPhotos] = useState(false);
  // Set on first touch of the slider, so the images are already arriving by
  // the time they unfold rather than popping in mid-animation.
  const [primed, setPrimed] = useState(false);
  useEffect(() => {
    setPhotos(false);
    setPrimed(false);
  }, [open]);

  // Opened from the contents rail. The cards sit in a single row, so scrolling
  // to one would not move the page; showing its write-up is the useful action.
  useEffect(() => {
    if (!openId) return;
    const sport = sports.find((s) => s.id === openId);
    if (sport) setOpen(sport);
    onOpened?.();
  }, [openId, onOpened]);
  const [closing, setClosing] = useState(false);

  // The story below the slider is uncovered as it scrolls into view.
  const storyRef = useRef<HTMLDivElement>(null);
  useCurtainReveal(storyRef, open);

  // Keep the modal mounted while it animates out — 320ms, matching the exit
  // animation the project modal uses.
  const dismiss = () => {
    setClosing(true);
    window.setTimeout(() => {
      setOpen(null);
      setClosing(false);
    }, 320);
  };

  return (
    <div className="fun-row fun-row--sport">
      <div className="fun-row-head">
        {/* Every sport here is a favourite, so the star is always lit — there
            is no year axis to switch to. */}
        <span className="fun-pill is-active">
          <svg viewBox="0 0 24 24" aria-hidden="true" className="fun-pill-star">
            <path
              d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4-5.8-3-5.8 3 1.1-6.4L2.6 9.4l6.5-.9z"
              fill="currentColor"
            />
          </svg>
          Sport
          <span className="fun-pill-count">{sports.length}</span>
        </span>
      </div>

      <div className="sport-cards">
        {sports.map((s) => (
          <button
            key={s.id}
            type="button"
            className="sport-card"
            onClick={() => setOpen(s)}
          >
            <span className="sport-card-art">
              {s.image ? (
                <img
                  src={s.image}
                  alt=""
                  loading="lazy"
                  style={s.imageFocus ? { objectPosition: s.imageFocus } : undefined}
                />
              ) : (
                <span className="sport-card-mark" aria-hidden="true">
                  {s.label.charAt(0)}
                </span>
              )}
            </span>
            <span className="sport-card-label">{s.label}</span>
            <span className="sport-card-fav">{s.favourite}</span>
          </button>
        ))}
      </div>

      {open ? (
        <DetailModal
          crumb="Sport"
          title={open.label}
          closing={closing}
          onClose={dismiss}
        >
          <h1 className="pm-title">{open.label}</h1>

          {open.facts?.length ? (
            <dl className="pm-meta">
              {open.facts.map((f) => (
                <div key={f.label}>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          {/* The card image is a thumbnail, not a lead: repeating it here
              would only push the writing down the panel. Photographs inside
              the piece come from the body blocks instead. */}
          {open.blurb ? <p className="pm-lede">{open.blurb}</p> : null}

          {/* Every sport gets the slider, photographs or not yet: sliding it
              on a story with none simply changes nothing until they land. */}
          {open.body?.length ? (
            <PhotoSlider
              ball={open.id}
              open={photos}
              onChange={setPhotos}
              onPrime={() => setPrimed(true)}
            />
          ) : null}

          <div ref={storyRef}>
          {open.body?.map((block, i) =>
            block.kind === "text" ? (
              <p key={i} className="pm-para" data-curtain>
                {block.text}
              </p>
            ) : (
              // The wrapper animates open from nothing; the figure inside
              // keeps its own spacing so that collapses with it.
              <div
                key={i}
                className={`sp-reveal${photos ? " is-open" : ""}`}
                inert={!photos}
              >
                <figure
                  className={`sp-figure${
                    block.images.length > 1 ? " sp-figure--pair" : ""
                  }`}
                >
                  <span className="sp-figure-frames">
                    {block.images.map((img) => (
                      <span
                        key={img.src}
                        className={`sp-frame${
                          block.focus === "top" ? " sp-frame--top" : ""
                        }`}
                      >
                        <img
                          src={img.src}
                          alt={img.alt}
                          loading={primed ? "eager" : "lazy"}
                        />
                      </span>
                    ))}
                  </span>

                  {block.caption || block.credit ? (
                    <figcaption>
                      {block.caption}
                      {block.credit ? (
                        <>
                          {" "}
                          <a
                            href={block.credit.href}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {block.credit.name}, {block.credit.licence}
                          </a>
                        </>
                      ) : null}
                    </figcaption>
                  ) : null}
                </figure>
              </div>
            )
          )}
          </div>
        </DetailModal>
      ) : null}
    </div>
  );
};

export default SportRow;
