import { Fragment, useMemo, useState } from "react";
import { funRows, type FunItem, type FunRow, type FunYear } from "../data/fun";
import PlacesMap from "./PlacesMap";
import Reveal from "./Reveal";
import TrackListModal from "./TrackListModal";
import SportRow from "./SportRow";
import UsesRow from "./UsesRow";
import FunSidebar, { type SidebarEntry } from "./FunSidebar";
import { sports } from "../data/sports";

/** Sentinel for the starred tab, which is not a year. */
const FAVES = "__faves";

/** One category: favourites tab, year tabs, source link, then the covers. */
const Row = ({ row }: { row: FunRow }) => {
  const hasFaves = Boolean(row.favourites?.length);
  const [active, setActive] = useState(
    hasFaves ? FAVES : (row.years[0]?.year ?? "")
  );

  const showingFaves = active === FAVES && hasFaves;
  const year = row.years.find((y) => y.year === active);
  const items = showingFaves ? row.favourites! : (year?.items ?? []);

  // Kept mounted through the 320ms exit animation, as the project modal is.
  const [seeAll, setSeeAll] = useState<FunYear | null>(null);
  const [closing, setClosing] = useState(false);
  const dismiss = () => {
    setClosing(true);
    window.setTimeout(() => {
      setSeeAll(null);
      setClosing(false);
    }, 320);
  };

  return (
    <div className={`fun-row fun-row--${row.id}`}>
      <div className="fun-row-head">
        {/* The starred tab holds all-time favourites — it is the first option
            rather than a label, which is what the star is for. */}
        <button
          type="button"
          onClick={() => hasFaves && setActive(FAVES)}
          disabled={!hasFaves}
          className={`fun-pill${showingFaves ? " is-active" : ""}`}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="fun-pill-star">
            <path
              d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4-5.8-3-5.8 3 1.1-6.4L2.6 9.4l6.5-.9z"
              fill="currentColor"
            />
          </svg>
          {row.label}
          {hasFaves ? (
            <span className="fun-pill-count">{row.favourites!.length}</span>
          ) : null}
        </button>

        <div className="fun-years">
          {row.years.map((y) => (
            <button
              key={y.year}
              type="button"
              onClick={() => setActive(y.year)}
              className={`fun-year${y.year === active ? " is-active" : ""}`}
            >
              {y.year}
            </button>
          ))}
        </div>

        {/* The full list lives in a modal rather than sending people straight
            out to Apple Music. */}
        {!showingFaves && year?.total ? (
          <button type="button" className="fun-source" onClick={() => setSeeAll(year)}>
            See all {year.total}
          </button>
        ) : null}
      </div>

      <div className="fun-covers">
        {items.map((item) => (
          <Cover key={item.id} item={item} />
        ))}
      </div>

      {seeAll ? (
        <TrackListModal
          year={seeAll.year}
          crumb={row.label}
          source={
            seeAll.href && row.source
              ? { label: row.source.label, href: seeAll.href }
              : row.source
          }
          closing={closing}
          onClose={dismiss}
        />
      ) : null}
    </div>
  );
};

const Cover = ({ item }: { item: FunItem }) => {
  const Tag = item.href ? "a" : "div";
  return (
    <Tag
      className={`fun-cover${item.placeholder ? " is-placeholder" : ""}`}
      {...(item.href
        ? { href: item.href, target: "_blank", rel: "noopener noreferrer" }
        : {})}
    >
      <span className="fun-cover-art">
        {item.image ? (
          <img src={item.image} alt={item.title} loading="lazy" />
        ) : (
          <span className="fun-cover-initial" aria-hidden="true">
            {item.title.replace(/[[\]]/g, "").charAt(0)}
          </span>
        )}

        {item.tag ? <span className="fun-cover-tag">{item.tag}</span> : null}
      </span>
      <span className="fun-cover-title">{item.title}</span>
      <span className="fun-cover-by">{item.by}</span>
    </Tag>
  );
};

/**
 * Things heard, watched and visited — one row per category.
 *
 * Sport and Uses are their own components: neither has a year axis, and
 * Uses is a list rather than a grid of covers. Places is a map.
 */
const FunWall = ({ onJump }: { onJump: (selector: string) => void }) => {
  // A sport the rail asked to open, handed to SportRow and cleared by it.
  const [sportToOpen, setSportToOpen] = useState<string | null>(null);

  // Sport is the only row with real sub-sections: four sports, each with its
  // own write-up. The other rows are one list filtered by year, and listing
  // those years here would make the rail a second set of tabs rather than an
  // index of the section.
  const entries = useMemo<SidebarEntry[]>(() => {
    const byId = new Map(funRows.map((r) => [r.id, r]));
    const order = [...funRows.map((r) => r.id)];
    order.splice(order.indexOf("screen") + 1, 0, "sport");
    order.push("uses");

    return order.map((id) => {
      const row = byId.get(id);
      if (id === "sport") {
        return {
          id,
          label: "Sport",
          children: sports.map((sp) => ({ id: sp.id, label: sp.label })),
        };
      }
      return { id, label: row?.label ?? "Uses" };
    });
  }, []);

  return (
    <div className="fun-layout">
      <FunSidebar
        entries={entries}
        onJump={(id) => onJump(`.fun-row--${id}`)}
        // The only children are the sports, which are cards rather than
        // tabs: a click opens that sport's write-up.
        onPickChild={(_rowId, childId) => {
          onJump(".fun-row--sport");
          setSportToOpen(childId);
        }}
      />

      <Reveal stagger={0.1} className="fun-rows">
        {funRows.map((row) => (
          <Fragment key={row.id}>
            {row.id === "place" ? <PlacesMap row={row} /> : <Row row={row} />}
            {/* Sport sits between Screen and Places. */}
            {row.id === "screen" ? (
              <SportRow
                openId={sportToOpen}
                onOpened={() => setSportToOpen(null)}
              />
            ) : null}
          </Fragment>
        ))}
        <UsesRow />
      </Reveal>
    </div>
  );
};

export default FunWall;
