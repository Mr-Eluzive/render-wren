import type { Meta } from "@storybook/react-vite";
import { Preview } from "./registry";

export default { id: "card", title: "card" } satisfies Meta;

export const Illustrated = () => <Preview id="card--illustrated" />;
export const Compact = () => <Preview id="card--compact" />;
export const LongName = () => <Preview id="card--long-name" />;
export const MissingIllustration = () => <Preview id="card--missing-illustration" />;
