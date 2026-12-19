import { createRoot } from "react-dom/client";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@ui-sdk/react/button";
import { SegmentedControl, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import "./setup";
import { findCase, groups, Preview } from "./registry";
import { Icon } from "./Icon";
import mark from "./mark.svg";
import "./gallery.css";

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function Gallery() {
  const hash = useSyncExternalStore(subscribe, () => location.hash.slice(1));
  const { group, variant } = findCase(hash) ?? { group: groups[0], variant: groups[0].variants[0] };
  const [width, setWidth] = useState("wide");
  return (
    <div className="guide">
      <header className="masthead">
        <div className="brand">
          <img src={mark} width="46" alt="" />
          Wren Field Guide
        </div>
        <span className="inventory">
          {groups.length} components <span aria-hidden="true">/</span>{" "}
          {groups.reduce((count, item) => count + item.variants.length, 0)} variants
        </span>
      </header>
      <div className="spread">
        <nav className="index" aria-label="Component index">
          <p className="eyebrow">Component index</p>
          {groups.map((item, index) => (
            <Button
              key={item.key}
              render={<a href={`#${item.variants[0].id}`} />}
              aria-current={group === item ? "true" : undefined}
            >
              <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
              {item.title}
              {group === item && <Icon name="arrow" />}
            </Button>
          ))}
        </nav>
        <main className="explorer">
          <div className="heading">
            <h1>{group.title}</h1>
            <Button
              className="standalone"
              render={<a href={`/case/${variant.id}`} target="_blank" rel="noopener" />}
            >
              Open standalone <Icon name="external" size={16} />
            </Button>
          </div>
          <div className="tools">
            <nav aria-label="Variants" className="variants">
              {group.variants.map((item) => (
                <Button
                  key={item.id}
                  render={<a href={`#${item.id}`} />}
                  aria-current={variant === item ? "page" : undefined}
                >
                  {item.label}
                </Button>
              ))}
            </nav>
            <SegmentedControl
              aria-label="Preview width"
              className="width"
              value={width}
              onValueChange={(next) => next && setWidth(next)}
            >
              <SegmentedControlItem value="wide"><Icon name="wide" />Wide</SegmentedControlItem>
              <SegmentedControlItem value="narrow"><Icon name="narrow" />Narrow</SegmentedControlItem>
            </SegmentedControl>
          </div>
          <div className="canvas" data-width={width}>
            <Preview id={variant.id} embedded />
          </div>
          <div className="caption">
            <code>{variant.id}</code>
            <span>Variant {variant.number} of {group.variants.length}</span>
          </div>
        </main>
      </div>
    </div>
  );
}

function App() {
  if (!location.pathname.startsWith("/case/")) return <Gallery />;
  const match = findCase(location.pathname.slice("/case/".length));
  if (!match) {
    return <main><h1>Unknown case</h1><a href="/">Return to the field guide</a></main>;
  }
  document.title = `${match.group.title}: ${match.variant.label} | Wren Field Guide`;
  return <Preview id={match.variant.id} />;
}

createRoot(document.getElementById("root")!).render(<App />);
