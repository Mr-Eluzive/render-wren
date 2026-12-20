import { Icon } from "./Icon";
import wren from "./wren.svg";
import mark from "./mark.svg";

type CardVariant = "illustrated" | "compact" | "long-name" | "missing-illustration";

export function SpeciesCard({ variant }: { variant: CardVariant }) {
  const long = variant === "long-name";
  return (
    <article className={`bird-card ${variant}`}>
      <div className="plate">
        {variant === "missing-illustration" ? (
          <div className="placeholder">
            <img src={mark} width="52" alt="" />
            No illustration available
          </div>
        ) : (
          <img className="wren" src={wren} alt="A chestnut wren perched on a leafy branch" />
        )}
      </div>
      <div className="entry">
        <p className="eyebrow">Troglodytidae</p>
        <h2>{long ? "Carolina Wren of the Southern Appalachians" : "Carolina Wren"}</h2>
        <p className="latin"><i>Thryothorus ludovicianus</i></p>
        {variant !== "compact" && (
          <p className="note">
            A bright white eyebrow and an upturned tail give this little songbird away in the underbrush.
          </p>
        )}
        <div className="observation">
          <span><Icon name="pin" size={16} />Asheville, NC</span>
          <time dateTime="2025-05-18"><Icon name="calendar" size={16} />May 18, 2025</time>
        </div>
      </div>
    </article>
  );
}
