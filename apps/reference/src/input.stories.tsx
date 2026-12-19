import type { Meta } from "@storybook/react-vite";
import { Preview } from "./registry";

export default { id: "input", title: "input" } satisfies Meta;

export const Empty = () => <Preview id="input--empty" />;
export const Filled = () => <Preview id="input--filled" />;
export const Invalid = () => <Preview id="input--invalid" />;
export const ReadOnly = () => <Preview id="input--read-only" />;
